# 라이트루프 (WriteLoop)

라이트루프는 영어 문장을 한 번 쓰고 끝내는 앱이 아니라, **짧게 쓰고 → 피드백을 받고 → 다시 쓰고 → 학습 기록을 남기는 과정**을 반복하도록 돕는 영어 작문 학습 서비스입니다.

이 문서는 라이트루프를 처음 접하는 기획자, 디자이너, 개발자가 다음 내용을 한 번에 이해할 수 있도록 작성되었습니다.

- 라이트루프가 어떤 문제를 해결하는지
- 사용자가 어떤 학습 흐름을 경험하는지
- 모바일, 웹, 백엔드, 데이터베이스와 LLM이 어떻게 연결되는지
- 로컬에서 프로젝트를 실행하는 방법
- 환경변수, DB 마이그레이션, 테스트와 배포 시 주의할 점

> 현재 제품의 중심 클라이언트는 Expo 기반 모바일 앱입니다. Next.js 웹 앱도 같은 백엔드 API를 사용하는 별도 클라이언트로 유지되고 있습니다.

## 목차

1. [제품 이해하기](#제품-이해하기)
2. [주요 기능](#주요-기능)
3. [AI 피드백이 만들어지는 과정](#ai-피드백이-만들어지는-과정)
4. [기술 구조](#기술-구조)
5. [저장소 구조](#저장소-구조)
6. [처음 실행하기](#처음-실행하기)
7. [서비스별 개별 실행](#서비스별-개별-실행)
8. [환경변수](#환경변수)
9. [데이터베이스와 마이그레이션](#데이터베이스와-마이그레이션)
10. [테스트와 품질 검증](#테스트와-품질-검증)
11. [주요 API](#주요-api)
12. [개발할 때 자주 찾는 위치](#개발할-때-자주-찾는-위치)
13. [문제 해결](#문제-해결)
14. [배포](#배포)
15. [추가 문서](#추가-문서)

## 제품 이해하기

영어 작문을 공부할 때 학습자는 보통 다음 세 지점에서 막힙니다.

- 무엇을 써야 할지 떠오르지 않는다.
- 문법은 맞는 것 같지만 질문에 충분히 답했는지 알기 어렵다.
- 피드백을 읽어도 다음 문장을 실제로 어떻게 고쳐야 할지 모르겠다.

라이트루프는 이를 하나의 학습 루프로 해결합니다.

```text
질문 또는 상황 선택
    ↓
영어 답변 작성
    ↓
AI가 주제·문장 형태·문법·내용 슬롯을 진단
    ↓
지금 가장 중요한 피드백을 화면에 표시
    ↓
학습자가 다시 작성
    ↓
완료된 답변과 실제로 노출된 피드백을 기록
```

여기서 **슬롯(slot)**은 질문에 답하기 위해 필요한 의미 단위입니다. 예를 들어 “셀프 계산대의 장점과 단점은 무엇인가요?”라는 질문은 `ADVANTAGE`와 `DISADVANTAGE` 슬롯을 요구합니다. 학습자가 장점만 썼다면 라이트루프는 단순히 문법을 고치는 데 그치지 않고, 빠진 단점을 다음 학습 미션으로 제안합니다.

## 주요 기능

### 지금 영어로

그 순간 떠오른 생각을 짧은 영어 문장으로 남기는 연습입니다.

- 부담 없이 한 문장부터 작성
- 원하는 시간에 연습 알림 설정
- 작성 기록 동기화
- 하루 표현을 돌아보는 리플렉션
- 문장을 확장하거나 다듬는 AI 코치 피드백

### 질문 답변

질문에 맞는 영어 답변을 만들고 여러 차례 고쳐 쓰는 핵심 학습 흐름입니다.

- 오늘의 추천 질문
- 난이도 `I(입문)`, `A(쉬움)`, `B(보통)`, `C(도전)`
- 질문 해석, 단어와 표현 힌트
- 질문별 필수 슬롯과 깊이 슬롯 진단
- 문장 구조와 문법 교정
- 빠진 내용을 채우기 위한 문장 골격과 추천 표현
- 완료 시 모범답안과 누적 피드백 확인

### 영어일기

하루의 경험을 자유롭게 작성하고 글 전체 관점의 피드백을 받습니다.

- 일기 작성과 임시 저장
- 날짜별 기록과 달력 조회
- 문법, 흐름, 표현에 대한 AI 피드백
- 수정한 일기 저장과 다시 보기

### 학습 기록과 보조 기능

- 답변 시도와 차수별 피드백 타임라인
- 월별 작성 현황과 연속 학습 기록
- 저장한 영어 표현
- 자주 발생한 실수
- 이메일 및 소셜 로그인
- 앱 업데이트 안내
- 앱 안에서 의견과 오류 제보 전송
- 홈 화면 기능 소개 튜토리얼

## AI 피드백이 만들어지는 과정

라이트루프의 피드백은 LLM 응답을 그대로 화면에 보여주는 구조가 아닙니다.

### 1. 질문 메타데이터를 읽습니다

백엔드는 원래 질문과 함께 다음 정보를 읽습니다.

- 답변 유형과 예상 시제·시점
- 필수 슬롯과 선택·깊이 슬롯
- 질문별 슬롯의 의미 역할
- 슬롯이 충족됐다고 볼 수 있는 기준
- 최소 깊이 슬롯 수

### 2. LLM이 답변을 구조화해 진단합니다

선택된 LLM 제공자는 원래 질문과 학습자 답변을 함께 보고 다음 축을 진단합니다.

- 질문 주제와 관련 있는가
- 완전한 문장인가, 문장 조각인가
- 의미 전달을 막는 문법 오류가 있는가
- 각 슬롯을 어떤 원문 증거가 충족하는가
- 충족되지 않았거나 막연한 슬롯은 무엇인가
- 어떤 문장 교정과 보강 표현이 필요한가

### 3. 백엔드가 계약을 검증합니다

LLM 출력은 정해진 JSON 계약을 통과해야 합니다.

- 슬롯 증거가 학습자 원문의 정확한 부분 문자열인지 확인
- 문법 교정 전·후 문자열이 실제 답변과 연결되는지 확인
- 슬롯 상태와 evidence/support 조합이 모순되지 않는지 확인
- 교정된 전체 답변과 개별 교정 항목이 일치하는지 확인
- 계약 오류를 제한적으로 복원하고, 필요한 경우 오류 사유와 함께 한 번 재요청

### 4. 서버가 이번 차수의 미션을 결정합니다

현재의 큰 우선순위는 다음과 같습니다.

```text
주제 이탈
→ 문장 구조 문제
→ 의미 전달을 막는 언어 오류
→ 누락된 필수 내용
→ 가벼운 언어 오류
→ 선택·깊이 내용
→ 완료
```

사용자에게는 이 순서에 따라 지금 가장 먼저 해결할 미션과 관련 피드백이 표시됩니다. 문법 교정이 여러 개라면 한 차수에서 함께 보여줄 수 있으며, 화면은 일부를 먼저 보여주고 나머지를 접고 펼치는 방식으로 제공합니다.

### 5. 실제 노출 결과를 저장합니다

화면에 보여준 피드백 스냅샷을 답변 차수와 함께 저장합니다. 따라서 기록 화면에서도 당시 사용자가 실제로 본 피드백을 다시 확인할 수 있습니다.

AI 요청의 성공·실패, 계약 재시도, 제공자 재시도, 입력·출력 토큰, 처리시간은 `feedback_diagnosis_logs`에서 관측합니다.

## 기술 구조

```text
┌─────────────────────────────────────────────────────┐
│ 클라이언트                                           │
│ Expo / React Native 모바일 앱 · Next.js 웹 앱       │
└──────────────────────┬──────────────────────────────┘
                       │ HTTPS / JSON
┌──────────────────────▼──────────────────────────────┐
│ Nginx                                                │
│ 웹·API 라우팅, TLS 종료, 타임아웃                    │
└──────────────────────┬──────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────┐
│ Spring Boot 3 / Java 21                             │
│ 인증, 질문, 피드백, 일기, 기록, 관리자 API          │
├──────────────────────┬──────────────────────────────┤
│ MySQL 8             │ Redis 7                      │
│ 영속 데이터          │ 요청 제한과 단기 상태        │
└──────────────────────┴──────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────┐
│ LLM 제공자                                           │
│ OpenAI Responses API                                 │
└─────────────────────────────────────────────────────┘
```

| 영역 | 기술 | 역할 |
|---|---|---|
| 모바일 | Expo SDK 55, React Native 0.83, React 19, Expo Router | iOS·Android 사용자 앱 |
| 웹 | Next.js 15, React 19, TypeScript | 웹 클라이언트와 관리자 화면 |
| 백엔드 | Java 21, Spring Boot 3.4, Spring Data JPA | REST API와 도메인 정책 |
| 데이터 | MySQL 8 | 사용자, 질문, 답변, 피드백, 일기 영속화 |
| 단기 상태 | Redis 7 | 분산 요청 제한과 임시 상태 |
| AI | OpenAI Responses API | 작문·일기·코치 피드백 |
| 인프라 | Docker Compose, Nginx, EAS | 로컬 통합 실행, 프록시, 모바일 빌드·제출 |

라이트루프는 현재 LangChain이나 별도 RAG 프레임워크를 사용하지 않습니다. 백엔드의 전용 LLM 클라이언트가 구조화 출력 계약과 검증 정책을 직접 관리합니다.

## 저장소 구조

```text
WriteLoop/
├─ apps/
│  ├─ backend/                 # Spring Boot REST API
│  │  ├─ src/main/java/com/writeloop/
│  │  │  ├─ config/            # 보안, CORS, 시드, 필터 설정
│  │  │  ├─ controller/        # HTTP API 진입점
│  │  │  ├─ dto/               # API 및 LLM 계약 DTO
│  │  │  ├─ persistence/       # JPA Entity와 Repository
│  │  │  └─ service/           # 도메인·피드백·인증 로직
│  │  └─ src/test/             # 백엔드 단위·통합 테스트
│  ├─ mobile/                  # Expo / React Native 앱
│  │  ├─ src/app/              # Expo Router 화면
│  │  ├─ src/components/       # 공통 UI 컴포넌트
│  │  ├─ src/lib/              # API, 타입, 세션, 상태 유틸리티
│  │  └─ assets/               # 아이콘, 폰트, 이미지
│  └─ frontend/                # Next.js 웹 앱
├─ infra/
│  ├─ mysql/schema/            # 예전 번호순 SQL 마이그레이션 001~107 (동결, 기록용)
│  └─ nginx/                   # 개발·운영 Nginx 설정
├─ scripts/
│  ├─ feedback-quality/        # LLM 회귀 테스트 케이스와 판정 규칙
│  ├─ prompt-metadata-review/  # 질문 메타데이터 검토 도구
│  └─ test-*.ps1               # MySQL 마이그레이션 검증
├─ docs/                       # 설계, 실험, 품질 보고서
├─ docker-compose.yml
├─ package.json                # 루트와 웹 명령
└─ README.md
```

`artifacts/`, `.codex_logs/`, `reports/`, `test-results/`는 실행 중 생성되는 결과물입니다. 애플리케이션 소스와 혼동하거나 무심코 커밋하지 않도록 주의합니다.

## 처음 실행하기

### 준비물

| 도구 | 권장 버전 또는 용도 |
|---|---|
| Git | 저장소 내려받기 |
| Node.js | 20 LTS 이상 권장 |
| npm | Node.js에 포함된 버전 |
| Java JDK | 21 |
| MySQL | 8.x |
| Docker Desktop | Redis, 백엔드, 웹, Nginx 통합 실행 |
| Android Studio | Android 에뮬레이터와 SDK |
| Xcode | iOS 개발 시 필요, macOS 전용 |

### 1. 저장소를 내려받습니다

```powershell
git clone https://github.com/gyugyu1/writeLoop.git
Set-Location WriteLoop
```

### 2. 환경변수 파일을 준비합니다

```powershell
Copy-Item .env.dev.example .env
```

`.env`에서 최소한 다음 값을 자신의 환경에 맞게 수정합니다.

```dotenv
SPRING_DATASOURCE_URL=jdbc:mysql://host.docker.internal:3306/writeloop?useSSL=false&allowPublicKeyRetrieval=true&connectionTimeZone=Asia/Seoul&forceConnectionTimeZoneToSession=true
SPRING_DATASOURCE_USERNAME=writeloop_user
SPRING_DATASOURCE_PASSWORD=로컬_DB_비밀번호

OPENAI_API_KEY=발급받은_API_키
```

LLM은 OpenAI만 사용합니다([ADR-0017](docs/decisions/0017-remove-gemini.md)). 문장 피드백, 영어일기, 코치, Now in English 모두 같은 키를 씁니다.

API 키가 없어도 서버의 일부 기능은 실행할 수 있지만, 선택한 제공자가 필요한 AI 피드백은 사용할 수 없거나 제한된 로컬 대체 응답으로 동작할 수 있습니다.

### 3. 로컬 MySQL을 준비합니다

Docker Compose에는 MySQL이 포함되어 있지 않습니다. MySQL 8을 별도로 실행한 뒤 개발용 DB와 사용자를 만듭니다.

```sql
CREATE DATABASE IF NOT EXISTS writeloop
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'writeloop_user'@'%'
  IDENTIFIED BY '로컬_DB_비밀번호';

GRANT ALL PRIVILEGES ON writeloop.* TO 'writeloop_user'@'%';
FLUSH PRIVILEGES;
```

`'%'` 호스트 권한은 Docker 컨테이너에서 호스트 MySQL로 접속하기 위한 **로컬 개발 예시**입니다. 운영 DB에서는 실제 애플리케이션 호스트만 허용해야 합니다.

DB는 기본 문자셋을 맞춰 빈 상태로만 만들어 둡니다. 테이블과 기준 데이터(질문, 힌트, 과제 메타데이터)는 백엔드가 처음 시작할 때 Flyway가 `V107__baseline.sql`부터 자동으로 만듭니다.

```sql
CREATE DATABASE writeloop DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

`infra/mysql/schema`의 SQL을 빈 DB에 순서대로 실행하면 운영과 같은 구조가 나오지 않으므로 사용하지 않습니다(`docs/decisions/0013`).

### 4. Docker 통합 환경을 실행합니다

Docker Desktop을 먼저 실행한 뒤 다음 명령을 사용합니다.

```powershell
docker compose up -d --build
docker compose ps
```

기본 개발 주소는 다음과 같습니다.

| 대상 | 주소 |
|---|---|
| 웹 앱 | `http://writeloop.localtest.me` |
| 백엔드 API | `http://api.localtest.me` |
| 헬스 체크 | `http://api.localtest.me/health` |

정상 응답 예시입니다.

```json
{
  "status": "ok",
  "service": "english-learning-backend",
  "timestamp": "2026-08-14T00:00:00Z"
}
```

로그와 종료 명령은 다음과 같습니다.

```powershell
docker compose logs -f writeloop-backend
docker compose down
```

### 5. Android 모바일 앱을 실행합니다

모바일 앱은 루트 npm workspace와 별도의 의존성 파일을 사용합니다.

```powershell
Set-Location apps/mobile
npm install
```

처음 한 번은 Android 에뮬레이터를 켜고 개발용 네이티브 앱을 빌드·설치합니다.

```powershell
npm run android
```

이후 Docker/Nginx 백엔드를 바라보며 실행할 때는 저장소 루트에서 다음 명령을 사용할 수 있습니다.

```powershell
npm run start:android-studio
```

Android 에뮬레이터에서 호스트 PC의 `localhost`는 에뮬레이터 자신을 뜻합니다. 라이트루프는 로컬 Nginx에 접근할 때 `http://10.0.2.2`를 사용하도록 실행 스크립트에서 자동 설정합니다.

## 서비스별 개별 실행

Docker 전체 구성을 사용하지 않고 각 서비스를 따로 실행할 때 참고합니다.

### 백엔드만 실행

MySQL과 Redis를 먼저 실행한 뒤 환경변수를 현재 터미널에 설정합니다.

```powershell
$env:SPRING_PROFILES_ACTIVE = "local"
$env:SPRING_DATASOURCE_URL = "jdbc:mysql://localhost:3306/writeloop?useSSL=false&allowPublicKeyRetrieval=true&connectionTimeZone=Asia/Seoul&forceConnectionTimeZoneToSession=true"
$env:SPRING_DATASOURCE_USERNAME = "writeloop_user"
$env:SPRING_DATASOURCE_PASSWORD = "로컬_DB_비밀번호"
$env:SPRING_DATA_REDIS_HOST = "localhost"
$env:SPRING_DATA_REDIS_PORT = "6379"
$env:OPENAI_API_KEY = "발급받은_API_키"

Set-Location apps/backend
.\gradlew.bat bootRun
```

백엔드는 `http://localhost:8080`에서 실행됩니다.

루트 `.env` 파일은 Docker Compose가 자동으로 읽지만, `gradlew bootRun`은 루트 `.env`를 자동으로 읽지 않습니다. 직접 실행할 때는 IDE 실행 구성 또는 셸 환경변수로 값을 전달해야 합니다.

### 웹 앱만 실행

```powershell
# 저장소 루트에서 실행
npm install
$env:NEXT_PUBLIC_API_BASE_URL = "http://localhost:8080"
npm run dev:frontend
```

기본 주소는 `http://localhost:3000`입니다.

### 모바일 앱의 API 모드

`apps/mobile/scripts/start-with-api-env.js`가 실행 환경에 맞는 API 주소와 ADB 포트 연결을 설정합니다.

| 명령 | API 대상 |
|---|---|
| `npm run start:android-studio` | Android 에뮬레이터 → 로컬 Nginx 80 포트 |
| `npm --prefix apps/mobile run start:android-studio:backend` | Android 에뮬레이터 → 로컬 Spring Boot 8080 포트 |
| `npm --prefix apps/mobile run start:android-device:nginx` | USB Android 기기 → 로컬 Nginx |
| `npm --prefix apps/mobile run start:android-studio:prod` | 개발 앱 → 운영 API |
| `npm run mobile:rn:web` | Expo 웹 실행 |

운영 API를 바라보는 명령은 실제 운영 데이터에 영향을 줄 수 있으므로 테스트 계정과 요청 내용을 반드시 확인합니다.

### 브랜치마다 다른 개발용 앱으로 띄우기(슬롯)

폰에 개발용 앱을 네 개(슬롯 1~4)까지 나란히 깔아, 브랜치(작업 사본)마다 자기 Metro를 보게 할 수 있습니다.

| 슬롯 | 앱 ID · 이름 | Metro 포트 |
|---|---|---|
| 1 | `kr.writeloop.dev` · 라이트루프 Dev(지금까지의 개발용 앱) | 8081 |
| 2 | `kr.writeloop.dev2` · 라이트루프 Dev 2 | 8082 |
| 3 | `kr.writeloop.dev3` · 라이트루프 Dev 3 | 8083 |
| 4 | `kr.writeloop.dev4` · 라이트루프 Dev 4 | 8084 |

1. 슬롯 앱 설치(처음 한 번, 또는 그 브랜치의 네이티브 코드가 바뀌었을 때): 그 체크아웃의 `apps/mobile`에서 `node scripts/install-dev-slot.js <슬롯>`
2. Metro 띄우기: 같은 곳에서 `node scripts/start-with-api-env.js <모드> --slot <슬롯>`(모드는 `local`·`local-nginx`·`device-nginx`·`prod`). 그 슬롯 포트로 Metro를 띄우고 `adb reverse`를 잇습니다.
3. 폰에서 그 슬롯 앱을 엽니다.

- 슬롯 앱마다 로그인과 저장 데이터가 따로입니다. 같은 계정이면 서버 데이터는 같습니다.
- 앱 ID가 다른 슬롯 2~4에서는 소셜 로그인이 안 될 수 있습니다. 이메일 로그인을 씁니다.
- 설치 스크립트는 포트를 `-PreactNativeDevServerPort`로 넘깁니다. `gradlew`를 직접 부를 때 `-PwriteloopDevSlot`만 주면 포트가 맞지 않아 빌드가 멈춥니다.

## 환경변수

전체 예시는 다음 파일이 권위값입니다.

- 로컬 Docker: `.env.dev.example`
- 운영 Docker: `.env.prod.example`
- 모바일 로컬: `apps/mobile/.env.example`
- 모바일 운영: `apps/mobile/.env.production.example`
- 백엔드 기본값: `apps/backend/src/main/resources/application.yml`

### 데이터와 서버

| 변수 | 설명 |
|---|---|
| `SPRING_PROFILES_ACTIVE` | 로컬에서는 `local`, 운영에서는 운영 정책에 맞는 프로필 |
| `SPRING_DATASOURCE_URL` | MySQL JDBC 주소 |
| `SPRING_DATASOURCE_USERNAME` | DB 사용자 |
| `SPRING_DATASOURCE_PASSWORD` | DB 비밀번호 |
| `SPRING_DATA_REDIS_HOST` | Redis 호스트 |
| `SPRING_DATA_REDIS_PORT` | Redis 포트, 기본 `6379` |
| `APP_CORS_ALLOWED_ORIGINS` | 브라우저 요청을 허용할 출처 목록 |
| `APP_FRONTEND_BASE_URL` | 인증 완료 후 돌아갈 웹 주소 |
| `APP_AUTH_TOKEN_SECRET` | 액세스·리프레시 토큰 서명 비밀값 |

### AI 제공자

| 변수 | 설명 |
|---|---|
| `OPENAI_API_KEY` | OpenAI API 키 |
| `OPENAI_FEEDBACK_MODEL` | 질문 답변 피드백 모델 |
| `OPENAI_DIARY_MODEL` | 일기 피드백 모델 |
| `OPENAI_COACH_MODEL` | 코치 모델 |
| `OPENAI_*_TIMEOUT_SECONDS`, `OPENAI_*_BUDGET_SECONDS` | 기능별 LLM 호출 제한시간과 요청 전체 마감(앱 제한보다 짧게, ADR-0016) |

모델 이름과 추론 설정은 배포 환경변수로 바뀔 수 있습니다. 특정 모델이 운영에 사용된다고 코드 기본값만 보고 단정하지 말고, 실제 배포 환경을 함께 확인합니다.

### 모바일과 웹

| 변수 | 설명 |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Next.js가 호출할 API 주소 |
| `EXPO_PUBLIC_API_BASE_URL` | Expo 공통 API 주소 |
| `EXPO_PUBLIC_API_BASE_URL_ANDROID` | Android 전용 API 주소 |
| `EXPO_PUBLIC_API_BASE_URL_IOS` | iOS 전용 API 주소 |
| `EXPO_PUBLIC_SENTRY_DSN` | 모바일 오류 추적(Sentry) DSN. 비어 있으면 보내지 않음 |

### 선택 기능

메일 발송, Google·Kakao·Naver·Apple 로그인, 오류 추적(`SENTRY_DSN`)은 관련 환경변수가 있을 때 활성화됩니다. 로컬에서 해당 기능을 사용하지 않는다면 값을 비워 둘 수 있습니다.

운영 비밀값은 `.env`, `eas.json`, 소스 코드 또는 문서에 직접 넣지 않습니다. 저장소의 `.gitignore`는 `.env*`를 제외하며 예제 파일만 추적합니다.

## 데이터베이스와 마이그레이션

### 기본 원칙

- 스키마와 데이터 변경은 [Flyway](https://documentation.red-gate.com/flyway) 마이그레이션으로만 합니다.
- 파일은 `apps/backend/src/main/resources/db/migration`에 `V109__설명.sql`처럼 다음 버전 번호로 추가합니다.
- 이미 push한 마이그레이션은 고치지 않습니다. Flyway가 체크섬으로 변경을 감지해 기동을 막습니다.
- 운영 DB에 적용될 변경은 배포 전에 백업을 확보합니다.
- MySQL 세션 시간대는 `+09:00`, 애플리케이션 시간대는 `Asia/Seoul`을 사용합니다.

### Flyway와 JPA의 관계

백엔드가 시작하면 Flyway가 JPA보다 먼저 실행되어, `flyway_schema_history`에 없는 버전만 순서대로 적용하고 기록합니다. 이어서 JPA가 `spring.jpa.hibernate.ddl-auto=validate`로 엔티티와 DB 구조를 검사합니다. 다르면 기동을 중단합니다. 그래서 엔티티를 바꿀 때는 같은 커밋에 마이그레이션을 함께 추가합니다.

꼭 필요할 때만 `SPRING_JPA_HIBERNATE_DDL_AUTO` 환경변수로 검증 방식을 바꿀 수 있습니다. `update`는 Hibernate가 마이그레이션과 다른 구조를 만들므로 공유 DB에는 쓰지 않습니다.

백엔드 시작 시 `PromptSeedConfig`가 기본 카탈로그와 일부 시드 질문을 보정합니다. 전체 활성 질문과 수동 검토 메타데이터는 기준선 `V107__baseline.sql`과 이후 마이그레이션에 들어 있습니다.

### 기준선과 예전 마이그레이션

- `infra/mysql/schema/001~107`은 Flyway 도입 전 손으로 적용하던 파일입니다. 기록용으로만 남기고 더 추가하지 않습니다.
- 이미 있던 DB(운영·로컬)는 처음 Flyway가 실행될 때 `107`로 기준선 표시만 하고, `108`부터 적용합니다.
- 빈 DB는 `V107__baseline.sql`(2026-10-22 운영 DB의 구조와 기준 데이터 덤프)부터 실행합니다.
- 배포 전후로 나눠야 하는 변경(예: 컬럼 삭제)은 두 번의 배포로 나눕니다. 먼저 새 코드와 호환되는 변경을 배포하고, 다음 배포에서 정리 마이그레이션을 넣습니다.

## 테스트와 품질 검증

### 백엔드 테스트

```powershell
Set-Location apps/backend
.\gradlew.bat test
```

### 마이그레이션 확인

마이그레이션을 추가하면 Docker로 확인합니다. 임시 MySQL 8.4·Redis 컨테이너에서 빈 DB(`V107__baseline.sql`부터)와 기존 DB(기준선 107) 양쪽으로 백엔드를 띄우고, 뷰가 조회되는지와 배포 전 백업(`mysqldump`, 운영 배포와 같은 클라이언트와 옵션)이 성공하는지 봅니다. 개발용 DB와 운영 DB에는 접속하지 않고, 끝나면 컨테이너를 지웁니다.

```bash
bash scripts/dev/check-db-migrations.sh --out <저장소 밖이나 git이 무시하는 결과 폴더> [--tables 테이블1,테이블2]
```

결과 폴더의 `summary.txt`에 단계별 OK/FAIL이 남습니다. 운영 배포는 마이그레이션 전에 백업하므로, 마이그레이션이 뷰를 깨뜨리면 그 배포는 통과하고 다음 배포의 백업에서 실패합니다(2026-10-24). 그래서 백업까지 확인합니다.

### 모바일 정적 검사

```powershell
Set-Location apps/mobile
npm run lint
npm run typecheck
```

### 웹 검사와 빌드

```powershell
# 저장소 루트에서 실행
npm run lint:frontend
npm run build:frontend
```

### DB 마이그레이션 검사

다음 PowerShell 스크립트는 Docker의 MySQL 8 컨테이너를 사용합니다. Docker Desktop이 실행 중이어야 합니다.

```powershell
.\scripts\test-prompt-slot-migration.ps1
.\scripts\test-manual-prompt-metadata-migration.ps1
.\scripts\test-feedback-canonical-migrations.ps1
.\scripts\test-korea-database-time-migration.ps1
```

### LLM 피드백 회귀 테스트

작은 세트(`cases.smoke.json`, 6건)는 스크립트 하나로 돌립니다. 임시 MySQL·Redis 컨테이너의 빈 DB로 백엔드를 띄우고, 실제 OpenAI로 케이스를 돌린 뒤 정리합니다. OpenAI 키는 스크립트가 저장소 루트 `.env`에서 꺼내 백엔드 프로세스에만 넘기며, 출력하거나 파일에 남기지 않습니다. 개발용 DB와 운영 DB에는 접속하지 않습니다.

```bash
# 비용 없이 케이스 형식과 예상 호출 수만 확인
bash scripts/dev/run-llm-smoke.sh --out <저장소 밖이나 git이 무시하는 결과 폴더> --dry-run
# 실제 실행(OpenAI 호출 비용 발생). 위에서 센 요청 수를 승인받아 --expect-requests로 줍니다. 수가 다르면 OpenAI를 부르지 않고 멈춥니다.
# 겨냥 케이스 파일을 더할 수 있습니다(요청 수는 모든 케이스 파일을 합친 수)
bash scripts/dev/run-llm-smoke.sh --out <저장소 밖이나 git이 무시하는 결과 폴더> --expect-requests <승인받은 요청 수> [--cases <케이스 파일>]
```

결과 폴더에 채점 리포트(케이스 파일마다 `reports/<케이스 파일 이름>/latest.json`)와 피드백 원문(`feedback-diagnosis-logs.tsv`)이 남고, `summary.txt`에 케이스 파일 해시와 실제로 쓴 모델이 남습니다. 요청 하나에 OpenAI 호출이 재시도까지 1~3번 생길 수 있습니다. 케이스가 쓰는 질문 중 운영에서 비활성화된 질문은 임시 DB에서만 활성화합니다(비활성 질문으로 요청하면 백엔드가 다른 질문으로 바꿔 평가가 어긋납니다).

아래는 이미 띄워 둔 로컬 백엔드에 직접 보내는 방법입니다.

테스트 케이스 문법만 확인하면 외부 API를 호출하지 않습니다.

```powershell
npm run feedback:quality -- --suite smoke --dry-run
```

실제 실행 중인 로컬 백엔드에 smoke suite를 보냅니다.

```powershell
npm run feedback:quality -- --suite smoke --base-url http://localhost:8080
```

실제 LLM 회귀 테스트는 API 비용과 시간이 발생하며 DB에 진단 로그가 남습니다. 대량 케이스를 실행하기 전에 다음을 확인합니다.

- 올바른 API 환경인지
- 테스트용 사용자 또는 guest ID를 사용하는지
- 동시 실행 수와 요청 제한이 적절한지
- 선택한 모델과 추론 레벨이 맞는지
- 결과 보고서 저장 위치가 맞는지

회귀 테스트 케이스는 `scripts/feedback-quality`, 실행 보고서는 기본적으로 `reports/feedback-quality`에 생성됩니다.

## 주요 API

| 영역 | 대표 API | 역할 |
|---|---|---|
| 상태 | `GET /health` | 백엔드 생존 확인 |
| 질문 | `GET /api/prompts` | 활성 질문 목록 |
| 추천 | `GET /api/prompts/daily/featured` | 오늘의 추천 질문 |
| 피드백 | `POST /api/feedback` | 답변 차수 피드백 생성 |
| 완료 | `POST /api/feedback/{sessionId}/complete` | 학습 루프 완료 |
| 코치 | `POST /api/coach/help` | 작성 아이디어와 표현 도움 |
| 일기 | `/api/diary/entries` | 일기 작성·조회·피드백 |
| 지금 영어로 | `/api/now-in-english/*` | 짧은 기록, 리플렉션, 코치 피드백 |
| 기록 | `/api/history/*` | 답변 기록과 학습 현황 |
| 인증 | `/api/auth/*` | 회원가입, 로그인, 토큰, 소셜 인증 |
| 표현 | `/api/saved-expressions` | 저장 표현 관리 |
| 의견 | `POST /api/user-feedback` | 사용자 의견과 오류 제보 |
| 관리자 | `/api/admin/*` | 질문, 앱 버전, 평가 관리 |

상세 요청·응답 계약은 `apps/backend/src/main/java/com/writeloop/controller`, `dto`와 각 클라이언트의 `lib/api.ts`, `lib/types.ts`를 함께 확인하는 것이 가장 정확합니다.

## 개발할 때 자주 찾는 위치

| 변경하려는 것 | 먼저 볼 위치 |
|---|---|
| 모바일 화면 | `apps/mobile/src/app` |
| 모바일 공통 UI | `apps/mobile/src/components` |
| 모바일 API와 타입 | `apps/mobile/src/lib/api.ts`, `apps/mobile/src/lib/types.ts` |
| 웹 화면 | `apps/frontend/app`, `apps/frontend/components` |
| 웹 API와 타입 | `apps/frontend/lib/api.ts`, `apps/frontend/lib/types.ts` |
| REST 엔드포인트 | `apps/backend/src/main/java/com/writeloop/controller` |
| 피드백 우선순위와 저장 | `FeedbackService.java` |
| OpenAI 호출과 재시도 | `OpenAiFeedbackClient.java` |
| canonical 출력 검증 | `CanonicalFeedbackContract.java` |
| 질문 슬롯 메타데이터 | `PromptTaskMetaSupport.java`, `infra/mysql/schema` |
| 일기 피드백 | `DiaryService.java`, LLM diary client·engine 파일 |
| 지금 영어로 | `NowInEnglishController.java`, 관련 service/client 파일 |
| 인증과 토큰 | `AuthController.java`, `AuthService.java`, token service 파일 |
| DB 엔티티 | `apps/backend/src/main/java/com/writeloop/persistence` |
| Nginx | `infra/nginx` |

새 기능을 만들 때는 모바일 화면만 수정하지 말고 다음 연결을 함께 확인합니다.

```text
클라이언트 타입
↔ API 요청·응답 DTO
↔ Service 정책
↔ Entity/SQL
↔ 기록 화면과 회귀 테스트
```

## 문제 해결

### Docker가 시작되지 않습니다

```powershell
docker version
docker compose ps
```

`dockerDesktopLinuxEngine` 파이프를 찾을 수 없다는 메시지가 나오면 Docker Desktop 엔진이 아직 실행되지 않은 상태입니다.

### 백엔드는 켜졌지만 DB 연결에 실패합니다

- MySQL 8이 실행 중인지 확인합니다.
- Docker에서 호스트 MySQL에 접근할 때 JDBC 호스트가 `host.docker.internal`인지 확인합니다.
- MySQL 사용자가 컨테이너 접속을 허용하는지 확인합니다.
- `.env`의 사용자명과 비밀번호가 실제 DB와 같은지 확인합니다.
- `docker compose logs -f writeloop-backend`에서 최초 원인을 확인합니다.

### Android 에뮬레이터가 API에 연결되지 않습니다

- 에뮬레이터에서 PC의 로컬 주소는 `10.0.2.2`입니다.
- Docker/Nginx 사용 시 `npm run start:android-studio`를 사용합니다.
- 백엔드 직접 실행 시 `npm --prefix apps/mobile run start:android-studio:backend`를 사용합니다.
- 이전 번들 캐시가 남았다면 `npm run mobile:rn:start:android-studio:clear`를 사용합니다.

### 모바일 앱이 검은 화면에서 멈춥니다

- Metro 터미널의 JavaScript 오류를 먼저 확인합니다.
- `adb logcat`에서 네이티브 크래시를 확인합니다.
- 백엔드와 앱 업데이트 확인 API가 응답하는지 확인합니다.
- 개발 클라이언트와 Expo SDK 네이티브 모듈 버전이 맞지 않으면 `npm run android`로 다시 빌드합니다.

### 피드백을 생성할 수 없다고 표시됩니다

- 선택한 LLM 제공자와 API 키가 맞는지 확인합니다.
- 기능별 모델 이름이 실제 계정에서 사용 가능한지 확인합니다.
- Nginx, 백엔드, LLM 요청 제한시간이 서로 맞는지 확인합니다.
- `feedback_diagnosis_logs`에서 `success`, 오류 단계, 계약 오류 사유, 제공자 재시도, 토큰과 처리시간을 확인합니다.
- 같은 답변을 무작정 반복 호출하기 전에 실패 원문 계약과 백엔드 검증 사유를 비교합니다.

### `api.localtest.me`가 열리지 않습니다

`localtest.me` 계열 도메인은 일반적으로 `127.0.0.1`로 해석됩니다. 회사 네트워크, VPN 또는 보안 DNS가 이를 막는다면 `localhost` 직접 실행 구성을 사용하거나 DNS 설정을 확인합니다.

## 배포

### 서버 배포 흐름

운영 서버는 메모리가 작아서 이미지를 빌드하지 않습니다. 빌드는 GitHub Actions가 하고, 서버는 받은 이미지를 실행만 합니다([ADR-0015](docs/decisions/0015-build-images-in-ci-and-deploy-from-ghcr.md)).

1. `main`에 push하면 [`ci.yml`](.github/workflows/ci.yml)이 백엔드 테스트, 웹 빌드, 모바일 타입 검사, 피드백 채점 규칙 테스트를 실행합니다. 문서만 바꾼 커밋은 건너뜁니다.
2. 모두 통과하면 백엔드·프론트엔드 이미지를 `ghcr.io/gyugyu1/writeloop-{backend,frontend}`에 커밋 SHA와 `latest` 태그로 올립니다.
   - 다만 마지막으로 운영 배포에 성공한 커밋 뒤로 개발 도구(`scripts/dev`)·채점 규칙·모바일(`apps/mobile`)·문서만 바뀌었으면, 검사만 하고 이미지와 배포(3번)는 건너뜁니다. 판단은 [`scripts/dev/deploy-needed.sh`](scripts/dev/deploy-needed.sh)가 하고, 결과와 이유는 CI 실행 요약의 "배포 필요 판단"에 남습니다(ADR-0015).
3. [`deploy.yml`](.github/workflows/deploy.yml)이 SSH로 서버에 접속해 저장소를 그 커밋으로 맞추고 [`scripts/ops/deploy.sh`](scripts/ops/deploy.sh)를 실행합니다.
   - 운영 DB를 `~/db-backups`에 백업합니다.
   - 이미지를 받아 백엔드·프론트엔드를 다시 시작합니다. Flyway 마이그레이션은 백엔드가 기동할 때 적용됩니다.
   - 백엔드 기동과 헬스체크(`/health`: DB·Redis 연결), 프론트엔드 상태를 확인하고, `infra/nginx`가 바뀌었으면 nginx를 다시 만듭니다.
   - 백엔드는 종료 신호를 받으면 진행 중인 요청을 최대 90초까지 마친 뒤 멈춥니다(`stop_grace_period: 100s`).
   - 서버에는 이번·직전 커밋 이미지만 남기고 나머지는 지웁니다. 더 예전 이미지는 GHCR에 남아 있습니다.
   - 공개 주소의 응답을 확인합니다.

PR에서는 1번 검사만 실행하고 배포하지 않습니다. 운영에 내보내지 않을 작업은 브랜치에서 진행합니다.

운영 서버에서 `docker compose build`나 `docker compose up --build`를 실행하지 마세요. 메모리가 모자라 서버가 멈출 수 있습니다.

### 재배포와 롤백

GitHub의 Actions → `Deploy` → `Run workflow`에 배포할 커밋 SHA를 넣어 실행합니다. CI가 이미지를 올린 커밋만 배포할 수 있습니다(배포를 건너뛴 커밋은 이미지가 없으니, 그 앞의 배포된 커밋을 넣습니다. 앱 코드는 같습니다). 서버에 없는 예전 이미지는 GHCR에서 다시 받습니다(공개 이미지라 저장 비용이 없습니다).

- 백엔드가 뜨지 않으면 배포 작업이 실패로 끝나고, 로그 끝부분과 이번 배포 전 백업 파일 경로를 출력합니다. 자동으로 되돌리지는 않습니다.
- 이전 SHA로 `Deploy`를 다시 실행해 되돌립니다. 마이그레이션이 DB를 바꿨다면 출력된 백업으로 복구합니다.

### Redis

모바일 로그인 유지 토큰(refresh token)은 Redis에만 저장됩니다. Redis 데이터는 `writeloop-redis-data` 볼륨에 있고 AOF로 매초 기록되므로, 컨테이너를 다시 만들어도 남습니다. 볼륨을 지우면(`docker compose down -v` 등) 모바일 사용자가 모두 로그아웃되니 주의하세요.

배포 스크립트는 Redis를 다시 만들지 않습니다. `docker-compose.yml`의 Redis 설정을 바꿨다면, 배포가 끝난 뒤 서버에서 직접 적용합니다.

```bash
cd /home/ubuntu/writeLoop
sudo docker compose up -d --no-deps writeloop-redis
sudo docker exec writeLoop-redis redis-cli DBSIZE   # 키 수가 그대로인지 확인
```

### 필요한 GitHub 설정

- 저장소 시크릿 `PROD_SSH_KEY`: 운영 서버 접속용 SSH 개인 키(배포 전용 키). 서버 주소와 접속 계정은 `deploy.yml`에 적혀 있습니다.
- GHCR 로그인에는 작업마다 발급되는 `GITHUB_TOKEN`을 쓰므로 별도 토큰이 필요 없습니다.
- 운영 비밀값(DB, OpenAI, OAuth 등)은 GitHub이 아니라 운영 서버의 `.env`에 있습니다.

### 배포 전 확인사항

- 새 마이그레이션이 `db/migration`에 있고, 빈 DB와 기존 DB 모두에서 백엔드가 기동하는가
- 이전 코드와 호환되지 않는 DB 변경(컬럼 삭제 등)을 두 번의 배포로 나눴는가
- 새 환경변수를 운영 서버 `.env`와 `docker-compose.yml`의 `environment:`에 모두 추가했는가
- LLM 피드백을 바꿨다면 smoke 회귀 테스트가 목표 제공자·모델에서 통과했는가
- 배포 후 Actions 실행 결과와 운영 주요 화면을 확인했는가

### 모니터링

가동 상태는 외부 감시 서비스가, 오류는 Sentry가 모읍니다(ADR-0018). 학습자가 쓴 문장, 이메일, IP는 Sentry로 보내지 않습니다.

**가동 감시(Better Stack)**

| 주소 | 확인하는 것 |
|---|---|
| `https://api.writeloop.kr/health` | 백엔드, DB, Redis. 하나라도 안 되면 503 |
| `https://writeloop.kr/healthz` | 웹 |

3분 간격으로 확인하고 이메일과 앱 푸시로 알립니다. 배포 때 백엔드가 잠깐 멈추므로 확인 대기(Confirmation period)를 백엔드 3분, 웹 1분으로 두고, 도메인에 IPv6 주소가 없어 IPv4로만 확인합니다. 한국 번호로는 전화 알림을 받을 수 없습니다(2026-10 기준). 코드 설정은 없습니다.

**Sentry**

Sentry에서 프로젝트를 두 개 만듭니다. 백엔드는 Spring Boot, 모바일은 React Native를 고릅니다.

| 어디에 | 무엇을 |
|---|---|
| 운영 서버 `.env` | `SENTRY_DSN`(백엔드 프로젝트 DSN). 넣은 뒤 백엔드를 다시 만든다 |
| `apps/mobile/eas.json`의 `production.env` | `EXPO_PUBLIC_SENTRY_DSN`(모바일 프로젝트 DSN). 앱에 들어가는 공개 값이다 |
| `apps/mobile/eas.json`의 `production.env` | `SENTRY_ORG`(`writeloop-9f`), `SENTRY_PROJECT`(`writeloop-mobile`). 소스맵을 올릴 곳 |
| EAS 환경 변수(expo.dev > 프로젝트 > Environment variables, production, Secret) | `SENTRY_AUTH_TOKEN`(Sentry Organization Token). 스토어 빌드 때 소스맵을 올린다 |

- DSN이 비어 있으면 백엔드와 앱 모두 아무것도 보내지 않습니다. 로컬과 개발 빌드도 보내지 않습니다.
- 소스맵 업로드에 실패해도 빌드는 계속됩니다(`SENTRY_ALLOW_FAILURE`). 그때는 앱 오류 위치가 압축된 코드로 보입니다.
- 앱 오류 수집을 처음 넣은 빌드부터 스토어의 개인정보 항목을 고칩니다.
  - App Store Connect > 앱 개인정보 보호: 진단 > 충돌 데이터, 기타 진단 데이터. 사용자와 연결 안 됨, 추적 안 함, 목적은 앱 기능.
  - Google Play Console > 데이터 보안: 앱 정보 및 성능 > 비정상 종료 로그, 진단. 수집함, 공유 안 함, 전송 중 암호화.

**서버 로그**

백엔드 로그는 Docker 볼륨 `writeloop_writeloop-backend-logs`의 `backend.log`에 남습니다. 배포로 컨테이너를 다시 만들어도 지워지지 않고, 20MB마다 나눠 14일(최대 1GB)까지 둡니다. 컨테이너 화면 로그(`docker logs`)는 배포 때마다 지워집니다.

```bash
sudo docker exec writeLoop-backend tail -n 200 /app/logs/backend.log
sudo docker exec writeLoop-backend sh -c 'ls -lh /app/logs'   # 지난 파일은 backend.log.날짜.번호.gz
```

**기능별 LLM 토큰**

`feedback_timing_logs`의 LLM 단계 행(`phase_scope = 'LLM'`)에 호출마다 토큰이 남습니다. 문장 피드백(`ANSWER`), 영어일기(`DIARY`), Now in English(`NOW_IN_ENGLISH`), 코치(`COACH`)를 구분합니다.

```sql
SELECT feedback_type, DATE(created_at) AS day, COUNT(*) AS calls,
       SUM(llm_input_tokens) AS input_tokens, SUM(llm_cached_input_tokens) AS cached_input_tokens,
       SUM(llm_output_tokens) AS output_tokens, SUM(success = 0) AS failed
FROM feedback_timing_logs
WHERE phase_scope = 'LLM' AND created_at >= NOW() - INTERVAL 7 DAY
GROUP BY feedback_type, day
ORDER BY day DESC, feedback_type;
```

### 모바일

모바일 앱의 식별자는 iOS와 Android 모두 `kr.writeloop`입니다. 버전 정보는 `apps/mobile/app.json`, 빌드·제출 프로필은 `apps/mobile/eas.json`에서 관리합니다.

```powershell
Set-Location apps/mobile

# Android 운영 빌드와 제출
npx eas-cli build --platform android --profile production
npx eas-cli submit --platform android --profile production

# iOS 운영 빌드와 제출
npm run eas:build:ios
npm run eas:submit:ios
```

스토어 제출 전에 사용자 버전과 빌드 번호, 운영 API 주소, 앱 서명 계정, Google Play 서비스 계정 또는 App Store Connect 권한을 확인합니다.

## 추가 문서

전체 목록과 폴더 구조(결정 기록 `decisions/`, 설명서 `guides/`, 보고서 `reports/`)는 [`docs/README.md`](docs/README.md)에 있습니다. 자주 보는 문서는 이렇습니다.

| 문서 | 내용 |
|---|---|
| [`writeloop-project-onboarding-guide-2026-04-02.ko.md`](docs/guides/writeloop-project-onboarding-guide-2026-04-02.ko.md) | 코드 중심의 상세 온보딩 가이드 |
| [`writeloop-tech-stack-architecture-for-diagram-2026-04-22.ko.md`](docs/guides/writeloop-tech-stack-architecture-for-diagram-2026-04-22.ko.md) | 기술 스택과 배포 구조 |
| [`answer-loop-explained.md`](docs/guides/answer-loop-explained.md) | 답변 루프 개념 |
| [`english-feedback-flow.md`](docs/guides/english-feedback-flow.md) | 영어 피드백 처리 흐름 |
| [`diary-feedback-logic-report-2026-04-23.ko.md`](docs/reports/diary/diary-feedback-logic-report-2026-04-23.ko.md) | 일기 피드백 로직 |
| [`writeloop-feedback-contract-retry-150-report-2026-07-24.ko.md`](docs/reports/feedback/writeloop-feedback-contract-retry-150-report-2026-07-24.ko.md) | canonical 계약과 재시도 회귀 결과 |
| [`writeloop-active-prompt-manual-review-2026-07-23.ko.md`](docs/reports/prompts/writeloop-active-prompt-manual-review-2026-07-23.ko.md) | 활성 질문 수동 검토 결과 |
| [`backend-security-deployment-checklist-2026-04-15.ko.md`](docs/guides/backend-security-deployment-checklist-2026-04-15.ko.md) | 백엔드 보안·배포 체크리스트 |

문서는 특정 시점의 설계와 실험 결과를 기록합니다. README와 문서가 현재 코드와 다르면 실행 코드, `application.yml`, 최신 Flyway 마이그레이션, 최신 회귀 보고서를 우선 확인하고 문서도 함께 갱신해 주세요.
