---
name: deploy-ops
description: WriteLoop 운영 배포와 장애 대응. 사용자가 "푸시해"라고 했을 때, push 뒤 CI·배포를 지켜볼 때, 재배포·롤백할 때, 운영 장애를 조사하고 조치할 때, 모바일 스토어 빌드를 낼 때 읽는다.
---

# 배포와 장애 대응

## push

- "푸시해"를 받으면 push 전에, 쌓인 커밋 중 마이그레이션·운영 설정 변경이 있는지 알린다.
- push 관문(2026-11-29 사용자 결정): push 전에 `private/backlog.md`의 "검토 대기"를 본다. "검토 중"인 줄은 먼저 그 검토 에이전트의 답이 와 있는지 확인하고, 와 있으면 결과대로 줄을 고친다(통과면 지운다). 그 뒤에도 push할 커밋에 검토 중이거나 "고쳐야 함"이 남은 작업의 커밋이 들어 있으면 push하지 않고, 어느 작업이 남았는지 알린다. 사용자가 그래도 push하라고 하면 한다.
  - 검토가 끝난 작업만 먼저 내보내야 하면, 남은 작업의 커밋이 섞이지 않는 범위가 있는지 보고 사용자에게 묻는다. 커밋을 되돌리거나 순서를 바꿔 끼우지 않는다.
- push 뒤에는 CI와 배포(`gh run watch`)를 끝까지 보고, 운영 로그의 Flyway 적용 줄과 `/health`를 확인해 보고한다.
- CI가 실패하면 배포가 돌지 않아 운영은 그대로다. 원인을 알리고, 고쳐서 다시 push할지 묻는다. 배포나 운영 기동이 실패하면 바로 알리고 장애 대응으로 넘어간다.
- 마이그레이션이 든 커밋은 마이그레이션 확인이 모두 OK가 되기 전에는 push하지 않는다.
- 문서만 바뀐 push(`docs/**`, `**/*.md`, `.claude/**`, `.gemini/**`, `.agents/**`)는 CI와 배포가 돌지 않는다.
- 마지막 운영 배포 뒤로 개발 도구(`scripts/dev`)·채점 규칙(`scripts/feedback-quality`, `scripts/run-feedback-quality-check.mjs`)·모바일(`apps/mobile`)·문서만 바뀌었으면 CI는 돌고 이미지·배포는 건너뛴다(ADR-0015).
  - push 전에 배포가 도는지 알린다. 미리 보기: `$base = & 'C:\Program Files\Git\bin\bash.exe' scripts/dev/last-deployed-sha.sh gyugyu1/writeLoop; & 'C:\Program Files\Git\bin\bash.exe' scripts/dev/deploy-needed.sh "$base" <push할 커밋>`. 이유가 `no base commit to compare`이면 이 PC의 `gh` 조회가 실패한 것이라(CI는 따로 조회한다) "배포가 돈다"로 알리지 말고 미리 보기를 못 했다고 알린다.
  - push 뒤에는 CI 로그의 "배포 필요 판단" 줄(`base=… deploy=… (이유)`)과 이미지·배포 job의 skipped를 보고 보고한다. 배포를 건너뛰었으면 Flyway·`/health` 확인은 하지 않는다.

## 운영 서버 접속과 push 뒤 확인

- 접속: `ssh -i <메인 저장소 루트>/env_files/was-key.pem -o BatchMode=yes -o ConnectTimeout=15 ubuntu@api.writeloop.kr '<명령>'`(기본 경로 `C:/WriteLoop/env_files/was-key.pem`). 키 파일은 경로로만 쓰고 내용을 읽거나 출력하지 않는다. 메인 세션만 접속한다(GEMINI.md).
- 운영 DB 조회: 서버에서 `bash scripts/ops/prod-db.sh mysql writeloop -e "..."`로 한다(메인 세션만 권한 모드와 관계없이 조회 가능, ADR-0012). 운영 DB를 바꾸기 전에는 반드시 백업한다.
- 운영 서버에서 `docker compose build`나 `up --build`를 하지 않는다. 메모리가 모자라 서버가 멈춘다(2026-10-22 장애).
- CI와 배포: `gh run list --limit 3`으로 실행 번호를 보고 `gh run watch <번호> --exit-status`로 끝까지 본다(오래 걸리니 백그라운드로). 운영 배포는 CI 워크플로 안의 "운영 배포" job으로 이어서 돈다.
- Flyway와 기동: 서버에서 `sudo -n docker logs --since 30m writeLoop-backend 2>&1 | grep -iE "flyway|Successfully validated|is up to date|Migrating schema|Started WriteLoop|ERROR"`.
- 헬스: `curl -sS https://api.writeloop.kr/health`(DB·Redis가 모두 `up`이어야 한다). 웹은 `https://writeloop.kr/healthz`.

## 배포와 장애

- 배포(ADR-0015):
  - main push → GitHub Actions가 테스트하고 이미지를 GHCR에 올린 뒤, `deploy.yml`이 서버에서 `scripts/ops/deploy.sh`를 실행한다.
  - `deploy.sh`가 DB 백업, 이미지 받기, 재시작, 기동 확인을 한다. Flyway 마이그레이션은 백엔드가 기동할 때 적용된다.
  - 재배포·롤백은 Actions의 `Deploy` 워크플로를 커밋 SHA로 직접 실행한다. CI가 이미지를 올린 커밋만 된다. 배포를 건너뛴 커밋은 이미지가 없으니 그 앞의 배포된 커밋을 쓴다.
  - `deploy.sh`는 Redis를 다시 만들지 않는다. 모바일 로그인 유지 토큰이 Redis에만 있으니 Redis 볼륨을 지우지 않고, Redis 설정 변경은 README 절차로 직접 적용한다.
- 장애 대응:
  - 먼저 운영 로그와 DB를 조회해 원인을 확인한다. 사용자에게 선택지(직전 SHA로 롤백, 수정 배포, 운영 DB 직접 조치)와 각각의 위험을 알리고, 사용자가 고른 뒤 조치한다.
  - 롤백해도 DB는 돌아가지 않는다. 롤백 전에 그 사이 적용된 마이그레이션이 롤백할 코드와 맞는지 본다. 열을 지운 뒤라면 이전 코드는 `ddl-auto: validate`에 걸려 뜨지 않는다.
  - 배포 전 백업이 실패하면 롤백 배포도 같은 자리에서 멈춘다(`deploy.sh` 1단계). 백업을 막는 원인(깨진 뷰 등)을 운영 DB에서 직접 고칠지 묻는다. 직접 고쳤으면 같은 결과를 내는 마이그레이션으로 남기되, 이미 고친 운영에서도 실패하지 않게 쓴다(2026-10-24, V111).
  - 수정 배포에서도 재현 테스트와 마이그레이션 확인은 지킨다. 일반 작업에 드는 수정이면 독립 검토를 요청하되, 검토를 기다리지 않고 push할지는 사용자가 정한다. 장애 원인, 증상, 고친 것은 보고와 backlog에 남긴다.
  - 장애 중에는 LLM 회귀와 바뀐 영역 밖의 확인을 생략할 수 있다. 생략한 확인은 backlog에 적고 장애가 끝난 뒤 한다.
- 모바일 앱은 서버 배포와 별도로 스토어에 배포해야 반영된다. 스토어 빌드 전 버전 규칙은 피드백 로직 스킬 문서의 "Mobile Store Build Guardrail"을 따른다.
  - 새 API를 쓰는 모바일 기능은 서버 배포(push)가 끝난 뒤 스토어 빌드를 만든다. 빌드는 커밋된 깨끗한 상태에서 하고, 보고에 커밋 SHA를 적는다.

