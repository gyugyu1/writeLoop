// 기기 저장소(AsyncStorage)는 네이티브 모듈이라 시험 환경에 없다. 라이브러리가 주는 메모리 대역을 모든 시험에 깐다.
// 도장 카드의 차수 기록(src/lib/practice-attempt-history.ts)이 이 저장소를 써서, 그 모듈을 불러오는 화면 시험이 모두 필요로 한다.
// 자기 대역을 따로 두는 시험(jest.mock을 직접 부름)은 그 대역을 쓴다.
/* global jest, require */
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
