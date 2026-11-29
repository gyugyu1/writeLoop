// 화면 테스트의 그림 파일 require를 { testUri: "<경로>" }로 바꾼다(React Native의 jest/assetFileTransformer.js와 같은 값).
// React Native 것은 경로를 그 변환기 파일 자리(__dirname)에서 잰다. Paseo 작업 사본처럼 node_modules를 다른 폴더로 잇는
// junction이면 __dirname이 이어진 실제 폴더가 되어 경로가 "../../../../../../Users/…"처럼 바뀌고 스냅숏이 어긋난다.
// 그래서 같은 자리를 이 설정의 rootDir 기준(<rootDir>/node_modules/react-native/jest)으로 잡아, 어디서 돌려도 같은 값이 나오게 한다.
const createCacheKeyFunction = require("@jest/create-cache-key-function").default;
/* global __filename */
const path = require("path");

module.exports = {
  process: (_source, filename, options) => {
    const base = path.join(options.config.rootDir, "node_modules", "react-native", "jest");
    const testUri = path.relative(base, filename).replace(/\\/g, "/");
    return { code: `module.exports = { testUri: ${JSON.stringify(testUri)} };` };
  },
  getCacheKey: createCacheKeyFunction([__filename])
};
