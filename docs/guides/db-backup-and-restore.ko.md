# DB 백업과 복원 점검

배포 전에는 `deploy.sh`가 Flyway 실행에 앞서 덤프를 만든다. 배포가 없는 날에도 복구 지점을 확보하려면 `backup-db.sh`를 매일 별도로 실행한다. 두 스크립트는 `prod-db.sh`를 통해 실행 중인 백엔드의 접속 정보를 사용하므로 실행 계정에 비대화형 `sudo -n docker` 권한이 필요하다.

## 매일 새벽 백업

서버에서 배포에 쓰는 계정의 `crontab -e`에 다음 예시를 등록한다. 서버 시각 기준 매일 03시 15분에 실행한다. 저장소가 다른 곳에 있으면 경로를 조정한다. 로그는 접근 권한을 제한하고 실패 및 하루 이상 새 파일이 없는 경우에 알림을 설정한다.

```cron
SHELL=/bin/bash
PATH=/usr/local/bin:/usr/bin:/bin
15 3 * * * umask 077 && bash "$HOME/writeLoop/scripts/ops/backup-db.sh" >> "$HOME/db-backup.log" 2>&1
```

- 기본 디렉터리는 `$HOME/db-backups`다. 변경하려면 `BACKUP_DIR`에 절대 경로를 지정한다.
- 정기 백업은 `writeloop-daily-*.sql.gz`와 암호화본을 합쳐 최근 `BACKUP_KEEP_COUNT`개, 배포 백업은 `writeloop-before-deploy-*.sql.gz` 중 최근 `DEPLOY_BACKUP_KEEP`개를 남긴다. 각각 기본 14개다. 배포 백업은 압축 평문이므로 서버와 디스크 접근을 제한한다.
- 덤프는 `--single-transaction --routines --triggers`로 만들고 gzip 검사와 마지막 완료 문구 확인을 거친다. 정기 백업의 최소 압축 크기는 `BACKUP_MIN_BYTES`로 지정한다(기본 1024바이트). 정상 덤프 크기에 맞춰 조정한다. 실패한 덤프는 보관 목록에 넣지 않는다.

## 암호화와 외부 저장소

다음 두 변수는 선택 사항이다. cron 작업 줄 위에 필요한 변수를 절대 경로로 추가한다. 암호 파일과 전송 스크립트는 저장소 밖에 둔다.

```cron
BACKUP_ENCRYPTION_PASSPHRASE_FILE=/etc/db-backup/passphrase
BACKUP_OFFSITE_CMD=/usr/local/bin/upload-db-backup
```

암호 파일은 첫 줄에 임의의 긴 암호를 넣고 실행 계정만 읽게 한다(권한 600). 별도의 안전한 장소에 복구용 사본도 보관한다. 설정하면 OpenSSL AES-256-CBC와 PBKDF2로 암호화해 `.sql.gz.enc`만 남긴다. 이전 평문 파일은 자동 변환되지 않는다.

전송에는 실행 계정의 rclone remote 또는 AWS CLI 프로필을 미리 구성한다. S3는 버킷과 리전을, R2는 S3 호환 프로필과 해당 버킷의 엔드포인트를 설정한다. 전송 권한은 백업 경로로 제한한다. 아래 예시 중 한 명령을 선택해 `/usr/local/bin/upload-db-backup`으로 저장하고 실행 권한을 준다. 대상 이름은 실제 설정에 맞춘다.

```bash
#!/usr/bin/env bash
set -euo pipefail
exec rclone copy "$1" backup-remote:backup-bucket/db/
# S3
# exec aws s3 cp "$1" s3://backup-bucket/db/
# R2는 실행 환경에 R2_ENDPOINT를 지정한다.
# exec aws --endpoint-url "$R2_ENDPOINT" s3 cp "$1" s3://backup-bucket/db/
```

훅은 최종 파일 경로 하나를 받는다. 업로드에 실패하면 스크립트가 오류로 종료하고 로컬 파일은 남는다. 로그의 경로로 훅을 다시 실행한다. 원격 보존 기간과 버전 관리, 삭제 방지는 저장소에서 별도로 설정한다.

## 월 1회 복원 점검

1. 운영망과 분리된 점검 호스트에 외부 저장소에서 최근 파일 하나를 내려받는다. 복구용 암호 파일도 준비한다. 파일명과 백업 시각, 크기를 기록한다.
2. 아래 예시의 경로를 바꾸고 Bash에서 실행한다. 네트워크와 호스트 볼륨이 없는 일회용 MySQL에 복원한다. 운영 접속 정보를 사용하는 `prod-db.sh`는 점검에 사용하지 않는다.

```bash
set -euo pipefail
umask 077
file=/restore/backup.sql.gz.enc
key=/restore/passphrase
work=$(mktemp -d)
db=""
cleanup() {
  if [[ -n $db ]]; then docker rm -f "$db" >/dev/null || true; fi
  rm -f "$work/dump.sql.gz"
  rmdir "$work"
}
trap cleanup EXIT
if [[ $file == *.enc ]]; then
  openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$key" -in "$file" -out "$work/dump.sql.gz"
  file="$work/dump.sql.gz"
fi
gzip -t "$file"
db=$(docker run -d --rm --network none -e MYSQL_ALLOW_EMPTY_PASSWORD=yes mysql:8.0)
for i in {1..60}; do
  if docker exec "$db" mysqladmin --protocol=tcp -h 127.0.0.1 ping --silent >/dev/null 2>&1; then break; fi
  sleep 2
done
docker exec "$db" mysql -e 'CREATE DATABASE writeloop CHARACTER SET utf8mb4'
gzip -dc "$file" | docker exec -i "$db" mysql writeloop
docker exec "$db" mysql writeloop -e '
  SELECT version, success FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 5;
  SELECT COUNT(*) FROM prompts;
  SHOW FULL TABLES WHERE Table_type = "VIEW";
  SHOW TRIGGERS;
  SHOW PROCEDURE STATUS WHERE Db = "writeloop";'
```

3. 최신 마이그레이션 성공 여부와 주요 테이블 건수, 뷰·트리거·루틴 목록을 기대값과 비교한다. 복원 시간과 결과를 기록하고 점검용 파일을 안전하게 폐기한다. 실패하면 이전 백업으로 재점검하고 원인을 해결한다.

## 배포 실패와 비상 수동 롤백

`~/writeloop-deployed-sha`는 마지막으로 두 공개 주소 확인까지 통과한 커밋을 담는다. 실패 로그에서 배포 전 백업 경로와 자동 롤백 결과를 확인한다. 기본값 `AUTO_ROLLBACK=1`에서는 직전 로컬 이미지 두 개가 모두 있고 Flyway 경로에 변경이 없을 때만 앱을 재기동한다. 저장소와 nginx 설정은 현재 배포본에 남는다. 자동 복구에 성공해도 배포 종료 코드는 1이다.

**Flyway 변경이 있거나 적용 상태를 모르면 먼저 쓰기를 중단하고 현재 DB와 배포 전 백업을 보존한다.** 격리된 DB에서 복원과 버전 호환성을 확인한다. 배포 후 쓰기 손실을 평가하고 수정 마이그레이션 또는 검증한 복구본으로 전환한 다음 앱을 되돌린다. 백업을 운영 DB에 곧바로 덮어쓰지 않는다.

이전 코드와 DB가 호환되고 해당 SHA 이미지가 GHCR에 있으면 배포 저장소에서 다음을 실행한다. `GHCR_USER`와 `GHCR_TOKEN`은 기존 배포 환경을 통해 주입한다. 이미 성공 처리된 배포를 되돌릴 때는 상태 파일 대신 배포 기록에서 확인한 직전 성공 SHA를 지정한다.

```bash
set -euo pipefail
cd "$HOME/writeLoop"
previous=$(cat "$HOME/writeloop-deployed-sha")
git switch --detach "$previous"
AUTO_ROLLBACK=0 bash scripts/ops/deploy.sh "$previous"
```

공개 API와 웹 첫 화면, 두 앱의 헬스 상태를 다시 확인한다. nginx 설정도 실패한 배포에서 바뀌었다면 이전 설정이 실제로 적용됐는지 확인한다.
