# 코드 규칙: 웹과 모바일

`code-rules` 스킬에서 떼어 낸 부분이다. 테스트 공통 규칙은 `SKILL.md`의 "테스트(공통)"에 있다.

## 웹과 모바일

- 응답 구조를 바꾸면 웹(`apps/frontend/lib/types.ts`)과 모바일(`apps/mobile/src/lib/types.ts`) 타입을 함께 바꾼다.
- 기능은 두 화면에 맞춰 넣는다.
- API 요청·응답은 스토어에 나가 있는 모바일 버전과 호환되게 바꾼다. 서버는 push하면 바로 바뀌지만, 사용자 폰의 옛 앱은 업데이트할 때까지 그대로다.
  - 응답 필드는 추가만 한다. 옛 앱은 모르는 필드를 무시한다.
  - 요청 필드는 선택으로만 추가하고 서버에 기본값을 둔다. 옛 앱은 새 필드를 보내지 않는다.
  - 응답의 enum 값(미션 종류 등)을 추가하면, 옛 앱이 모르는 값을 받았을 때 어떻게 되는지 확인한다. 모르는 필드와 달리 화면이 깨질 수 있다.
  - 필드를 지우거나 이름·의미를 바꾸는 일은, 새 필드를 쓰는 앱을 스토어에 내보내고 최소 지원 버전(`APP_VERSION_*_MINIMUM_SUPPORTED`)을 올린 뒤의 배포에서 한다. 열 삭제를 배포 두 번으로 나누는 것과 같다.

## 테스트

- 웹(`apps/frontend/tests/`): Vitest와 Testing Library로 쓴다. 화면은 렌더하고 사용자처럼 조작한 뒤 화면이 바뀐 것을 단언한다.
  - 네트워크(`lib/api.ts`)와 `next/image`·`next/navigation` 같은 Next.js 전용 모듈은 `vi.mock`으로 대신한다.
  - Testing Library의 조작(`userEvent`)은 Vitest 가짜 타이머에서 멈추므로, 조작 전에 `vi.useRealTimers()`로 돌린다(시각만 고정하려면 `vi.useFakeTimers({ toFake: ["Date"] })`).
- 모바일(`apps/mobile/tests/`): Jest(`jest-expo`)와 React Native Testing Library로 쓴다. `src/app/` 아래에는 두지 않는다(Expo Router가 화면으로 잡는다).
  - 네트워크(`@/lib/api`), 라우터(`expo-router`), 기기 저장소(`expo-secure-store`, AsyncStorage) 같은 모듈은 `jest.mock`으로 대신하고, 안전 영역은 `jest.requireActual("react-native-safe-area-context/jest/mock").default`를 쓴다.
  - Testing Library 14는 `render`와 `fireEvent`가 비동기라 `await`를 붙인다.
