test("Metro는 Sentry/Expo의 변환 인자와 옵션을 보존하고 inlineRequires를 켠다", async () => {
  const getTransformOptions = jest.fn(async () => ({
    transform: { experimentalImportSupport: true, inlineRequires: false },
    preloadedModules: { startup: true }
  }));
  jest.doMock("@sentry/react-native/metro", () => ({
    getSentryExpoConfig: () => ({ transformer: { getTransformOptions } })
  }));
  const config = jest.requireActual("../metro.config.js");
  const args = [["index.js"], { dev: false, platform: "ios" }, jest.fn()];
  expect(await config.transformer.getTransformOptions(...args)).toEqual({
    transform: { experimentalImportSupport: true, inlineRequires: true },
    preloadedModules: { startup: true }
  });
  expect(getTransformOptions).toHaveBeenCalledWith(...args);
});
