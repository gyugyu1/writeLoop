// 화면 테스트에서 외모 부품 모델 파일(assets/models/appearance/**.glb) require를 앱 폴더 기준 경로 글("assets/models/…glb")로 바꾼다.
// 앱 번들(Metro)은 .glb를 자산 번호로 싣는다. 테스트는 고른 것만 읽는 부품(외모 부품 등)이 어느 파일을 고르는지 이 경로로 본다.
// 테스트 파일이 jest.mock으로 모델 파일을 가짜로 두면 그쪽이 앞선다.
const createCacheKeyFunction = require("@jest/create-cache-key-function").default;
/* global __filename */
const path = require("path");

module.exports = {
  process: (_source, filename, options) => {
    const relative = path.relative(options.config.rootDir, filename).split(path.sep).join("/");
    return { code: `module.exports = ${JSON.stringify(relative)};` };
  },
  getCacheKey: createCacheKeyFunction([__filename])
};
