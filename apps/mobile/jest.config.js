// 모바일 화면 테스트(tests/). Expo가 안내하는 jest-expo 설정을 쓰고, 앱 번들(Metro)과 따로 돈다.
// tsconfig의 경로 별칭(@/*)을 테스트에서도 같게 푼다.
// expo-modules-core는 npm이 expo 패키지 안쪽(node_modules/expo/node_modules)에만 설치한다. 앱 번들은 Expo의
// 자동 연결 해석기가 그 복사본으로 찾아 주므로, 테스트도 같은 복사본을 쓰게 한다.
// Paseo 작업 사본(~/.paseo/worktrees/…)에서도 같은 결과가 나오게 두 가지를 맞춘다.
// - 테스트 파일 찾기: testMatch 글롭에 <rootDir>를 쓰면 jest가 Windows 경로의 점 폴더(.paseo) 앞 역슬래시를 글롭 이스케이프로 남겨
//   테스트를 하나도 찾지 못한다. 그래서 이 파일 자리의 tests/를 슬래시만 쓴 절대 경로 글롭으로 적는다(찾는 범위는 같다).
//   testRegex로 바꾸지 않는 것은 `npm run test -- --testMatch …`(tests/test-command.spec.test.ts)와 함께 쓸 수 없어서다.
// - 그림 경로: node_modules가 다른 폴더로 잇는 junction이어도 스냅숏의 그림 경로가 같게, React Native의 그림 변환기를
//   rootDir 기준으로 경로를 재는 tests/jest-asset-transformer.js로 바꾼다(키는 react-native 프리셋의 것과 같아야 덮어쓴다).
/* global __dirname */
const path = require("path");

const testsDir = path.join(__dirname, "tests").split(path.sep).join("/");

module.exports = {
  preset: "jest-expo",
  // The terrain and steering simulations use Math in their inner loops. Expose
  // Jest's Math directly so every sample does not cross the VM global proxy.
  sandboxInjectedGlobals: ["Math"],
  testMatch: [`${testsDir}/**/*.test.{ts,tsx}`],
  // 로비 버튼의 쉬는 동안 움직임을 끄고, 기기 저장소(AsyncStorage)와 진동(expo-haptics)·라룹이 펫 3D·마을에 따로 놓는 건물 대역을 깐다(까닭은 각 파일에)
  setupFiles: [
    "<rootDir>/tests/setup/lobby-hud-motion.js",
    "<rootDir>/tests/setup/async-storage.js",
    "<rootDir>/tests/setup/expo-haptics.js",
    "<rootDir>/tests/setup/lobby3d-pet.js",
    "<rootDir>/tests/setup/village-buildings.js"
  ],
  transform: {
    "^.+\\.(bmp|gif|jpg|jpeg|mp4|png|psd|svg|webp)$": "<rootDir>/tests/jest-asset-transformer.js",
    // 외모 부품 모델 파일(assets/models/appearance/**.glb)만 앱 폴더 기준 경로 글로 바꾼다(까닭은 그 파일에).
    // 다른 .glb(플레이어·나무·분수 등)는 지금까지처럼 jest-expo 기본 처리와 테스트마다의 가짜 모듈을 쓴다
    "^.+[\\\\/]assets[\\\\/]models[\\\\/]appearance[\\\\/].+\\.glb$": "<rootDir>/tests/jest-glb-transformer.js"
  },
  moduleNameMapper: {
    "^@/assets/(.*)$": "<rootDir>/assets/$1",
    "^@/(.*)$": "<rootDir>/src/$1",
    "^expo-modules-core$": "<rootDir>/node_modules/expo/node_modules/expo-modules-core",
    "^expo-modules-core/(.*)$": "<rootDir>/node_modules/expo/node_modules/expo-modules-core/$1"
  }
};
