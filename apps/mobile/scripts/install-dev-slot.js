// 개발용 앱 슬롯 N(1~4)을 이 체크아웃의 네이티브 코드로 빌드해 USB로 연결한 폰에 설치한다.
// 슬롯 N은 앱 ID kr.writeloop.dev(N이 1)·kr.writeloop.devN, 이름 "라이트루프 <포트>"(예: 라이트루프 8082), Metro 포트 8080+N이다
// (android/app/build.gradle의 writeloopDevSlot). 설치한 뒤에는 같은 체크아웃에서
//   node scripts/start-with-api-env.js <모드> --slot N
// 으로 Metro를 띄우고 폰에서 그 슬롯 앱을 연다. 네이티브 코드(네이티브 모듈, android/)가 바뀐 브랜치를 쓰면 그 슬롯만 다시 설치한다.
// 쓰는 법: node scripts/install-dev-slot.js <1-4>
/* global __dirname */
const { spawnSync } = require("node:child_process");
const { copyFileSync, existsSync } = require("node:fs");
const { join } = require("node:path");

const slot = Number(process.argv[2]);
if (!Number.isInteger(slot) || slot < 1 || slot > 4) {
  console.error("Usage: node scripts/install-dev-slot.js <1-4>");
  process.exit(1);
}

const androidDir = join(__dirname, "..", "android");
// 전체 경로로 부른다(이 환경은 NoDefaultCurrentDirectoryInExePath가 켜져 있어 cmd가 현재 폴더에서 gradlew.bat을 찾지 않는다)
const gradle = join(androidDir, process.platform === "win32" ? "gradlew.bat" : "gradlew");
// 작업 사본에는 git이 무시하는 android/local.properties(SDK 위치)가 없다. ANDROID_HOME이 없으면 기본 SDK 자리를 넘긴다
const sdkRoot =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  (process.env.LOCALAPPDATA && existsSync(join(process.env.LOCALAPPDATA, "Android", "Sdk")) ? join(process.env.LOCALAPPDATA, "Android", "Sdk") : "");
const env = sdkRoot ? { ...process.env, ANDROID_HOME: sdkRoot } : process.env;
// 작업 사본에는 git이 무시하는 android/app/debug.keystore(안드로이드 기본 개발용 서명 키)도 없다. 원본 체크아웃의 것을 복사해
// 모든 슬롯을 같은 키로 서명한다(다른 키로 서명하면 이미 깐 같은 앱 위에 다시 설치할 수 없다)
const keystore = join(androidDir, "app", "debug.keystore");
if (!existsSync(keystore)) {
  const common = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: androidDir, encoding: "utf8" });
  const mainKeystore = join((common.stdout ?? "").trim(), "..", "apps", "mobile", "android", "app", "debug.keystore");
  if (common.status !== 0 || !existsSync(mainKeystore)) {
    console.error(`[WriteLoop mobile] ${keystore} is missing and the main checkout's debug.keystore was not found.`);
    process.exit(1);
  }
  copyFileSync(mainKeystore, keystore);
  console.log(`[WriteLoop mobile] copied debug.keystore from ${mainKeystore}`);
}
const appId = slot === 1 ? "kr.writeloop.dev" : `kr.writeloop.dev${slot}`;
console.log(`[WriteLoop mobile] installing dev app slot ${slot} (${appId}, Metro port ${8080 + slot}) from ${androidDir}`);

const result = spawnSync(process.platform === "win32" ? `"${gradle}"` : gradle, ["installDebug", `-PwriteloopDevSlot=${slot}`, `-PreactNativeDevServerPort=${8080 + slot}`], {
  cwd: androidDir,
  env,
  stdio: "inherit",
  shell: process.platform === "win32"
});
if (result.status !== 0) process.exit(result.status ?? 1);
// gradlew.bat은 실패해도 종료 코드 0을 돌려줄 때가 있어 설치 여부를 adb로 한 번 더 본다
const adb = sdkRoot ? join(sdkRoot, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb") : "adb";
const listed = spawnSync(adb, ["shell", "pm", "list", "packages", appId], { encoding: "utf8" });
if (!(listed.stdout ?? "").split(/\r?\n/).includes(`package:${appId}`)) {
  console.error(`[WriteLoop mobile] ${appId} is not installed on the device after the build. Check the Gradle output above.`);
  process.exit(1);
}
console.log(`[WriteLoop mobile] done. Start Metro with: node scripts/start-with-api-env.js <mode> --slot ${slot}`);
