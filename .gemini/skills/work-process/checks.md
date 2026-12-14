# 변경 종류별로 더 할 것

`work-process` 스킬에서 떼어 낸 부분이다. `SKILL.md`의 "변경 종류별로 더 할 것"에 적힌 것이 바뀌면 그 줄을 읽고 따른다.

분류와 관계없이 지킨다. 실행 도구는 바뀐 경로로 확인을 고르지만, 단순 작업에서 확인 명령을 직접 돌릴 때도 빠뜨리지 않는다.

- DB 스키마를 바꾸면 마이그레이션 확인(`db-check`)을 돌리고, 실행 도구에 `--db-tables <바꾼 테이블>`을 준다(2026-10-24 V110 사고).
- 문장 피드백 LLM(프롬프트·스키마·모델·미션 선택)을 바꾸면 6건 회귀(`scripts/dev/run-llm-smoke.sh`)를 돌린다.
  - 이번 변경을 겨냥한 회귀 케이스를 구현 전에 10건 이하로 기록 폴더(`private/runs/<날짜>-<작업 이름>/`)에 `cases-target.json`으로 쓰고 `private`에서 커밋한다. 구현 뒤에 케이스를 고쳐 통과시키지 않는다.
    - 형식은 `scripts/feedback-quality/cases.smoke.json`과 같다. 고치려는 증상이 들어간 답변을 쓰고, 기대하는 미션과 금지하는 미션을 적는다. 질문 id와 질문 문장은 `apps/backend/src/main/resources/db/migration/V107__baseline.sql`의 `prompts`에서 찾는다.
    - 형식 확인: `node scripts/run-feedback-quality-check.mjs --cases <파일> --dry-run`
  - 요청 수(`--dry-run`, 케이스 파일을 모두 합친 수)를 사용자에게 알리고 승인받은 뒤, 실행 도구에 `--llm-approved <요청 수> --llm-cases <겨냥 케이스 파일>`을 줘서 겨냥 케이스와 6건 세트를 함께 돌린다. 요청 수가 다르면 도구가 OpenAI를 부르지 않고 FAIL로 끝난다.
  - 원본 리포트와 피드백 원문(`feedback-diagnosis-logs.tsv`)을 읽는다. 6건 세트의 알려진 실패 유형 셋(`reviewer.md`)은 따로 본다. 최종 보고에는 실제 응답 몇 개를 붙여 사용자도 보게 한다.
- 코치, 영어일기, Now in English의 LLM을 바꾸면, 아직 회귀 세트도 키를 넣어 부를 스크립트도 없다(일기 평가셋은 backlog). 사용자가 개발 앱에서 직접 불러 보고 판단한다. 최종 보고에 확인할 화면과 입력 예를 "사용자가 직접 볼 것"으로 적는다.
- `application*.yml`이 바뀌면 마이그레이션 확인(`check-db-migrations.sh`, 빈 DB·기존 DB로 백엔드 기동)을 돌린다. 빈 구성(설정 클래스, 생성자 의존성)만 바뀌면 백엔드 테스트의 통합 테스트가 앱 전체를 실제 DB로 띄우는 것으로 기동을 확인한다. CI도 둘 다 돌리지만 push 뒤에야 돌고, 실패하면 배포가 막힌다.
- 의존성을 올릴 때: Spring Boot·Flyway·MySQL 드라이버·Hibernate를 올리면 마이그레이션 확인도 돌린다. Expo나 네이티브 모듈을 올리면 스토어 빌드가 필요하다고 보고한다.
- 운영 설정 변경은 문법을 확인한다: compose는 `docker compose config -q`, 워크플로는 actionlint 컨테이너, `scripts/ops/*.sh`는 `bash -n`, nginx는 가능하면 `nginx -t`(실행 도구는 nginx를 돌리지 않고 `NEEDS`로 알린다).
  - `deploy.yml`을 바꾸면, 보고에 서버에서 `scripts/ops/deploy.sh`를 직접 돌리는 비상 롤백 방법을 적는다. 이 파일이 깨지면 Actions의 롤백도 같이 깨진다.
- Claude 설정(`.claude/hooks`, `.claude/settings.json`)을 바꾸면 훅의 파이썬 문법(`ast.parse`, 캐시 파일을 남기지 않는다)과 JSON 문법을 확인한다(실행 도구의 `claude-config`).
- 로컬 API 호출(`check-db-migrations.sh --api`, 실행 도구의 `--db-api <요청 파일>`. 한 줄에 `METHOD PATH [JSON 본문]`)은 로그인 없는 API만 부를 수 있다. 로그인이 필요한 API는 백엔드 테스트로 확인한다.

## 확인 명령 (Windows)

(`GEMINI.md`에서 옮김. 모든 `bash` 명령은 PowerShell에서 `& 'C:\Program Files\Git\bin\bash.exe' ...`로 실행한다.)

- 백엔드 테스트: `apps/backend`에서 `.\gradlew.bat test`(Docker 필요: 통합 테스트가 MySQL·Redis 컨테이너를 띄운다. 꺼져 있으면 `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/ensure-docker.sh`나 `docker desktop start`로 켠다). 종료 코드까지 보려면 Git Bash로 `& 'C:\Program Files\Git\bin\bash.exe' -c "cd apps/backend && ./gradlew test"`를 쓴다(`gradlew.bat`은 실패해도 종료 코드 0)
- 모바일 타입 검사: `apps/mobile`에서 `npm.cmd run typecheck`
- 모바일 테스트: `apps/mobile`에서 `npm.cmd run test`(Jest·jest-expo, 테스트는 `apps/mobile/tests/`)
- 웹 테스트: 저장소 루트에서 `npm.cmd run test --workspace @english-learning/frontend`(Vitest, 테스트는 `apps/frontend/tests/`)
- 웹 빌드: 저장소 루트에서 `npm.cmd run build --workspace @english-learning/frontend`
- 채점 규칙 테스트: `node --test scripts/feedback-quality/rules.test.mjs`
- 마이그레이션 확인(Docker 필요): `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/check-db-migrations.sh --out <결과 폴더>`(저장소 밖이나 git이 무시하는 폴더. 작업 중에는 `private/runs/` 아래)
- 문장 피드백 회귀(6건, Docker 필요, OpenAI 비용이 들어 사용자 승인 뒤): `& 'C:\Program Files\Git\bin\bash.exe' scripts/dev/run-llm-smoke.sh --out <결과 폴더> --expect-requests <승인받은 요청 수> [--cases <겨냥 케이스 파일>]`(결과 폴더 조건은 위 마이그레이션 확인과 같다). 작업 중에는 실행 도구(`work.sh run … --llm-approved <요청 수>`, `general-review.md`의 "실행 도구")로 돌린다
  - 임시 DB로 백엔드를 띄우고 `cases.smoke.json`을 실제 OpenAI로 돌린다. 키는 스크립트가 `.env`에서 꺼내 백엔드에만 넘긴다.
  - OpenAI를 실제로 호출하므로 비용이 든다. 돌리기 전에 `--dry-run`으로 요청 수를 보고, "요청 수(요청당 OpenAI 1~3회, 재시도 포함)"로 사용자에게 알려 승인받는다. 승인받은 수를 `--expect-requests`로 주며, 케이스의 요청 수와 다르면 스크립트가 OpenAI를 부르지 않고 멈춘다.
  - 리포트는 케이스 파일마다 `reports/<케이스 파일 이름>/latest.json`에 남는다. `completion` 필드는 줄여서 저장하므로, 스크립트가 피드백 원문(`feedback_diagnosis_logs`)을 결과 폴더에 따로 남긴다.
