const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const requestedArgs = process.argv.slice(2);
const helpRequested = requestedArgs.includes("--help") || requestedArgs.includes("-h");
// 개발용 앱 슬롯(1~4, android/app/build.gradle의 writeloopDevSlot). 슬롯 N은 Metro 포트 8080+N을 쓴다. 없으면 지금까지처럼 8081.
const slotIndex = requestedArgs.findIndex((argument) => argument === "--slot" || argument.startsWith("--slot="));
const slotValue =
  slotIndex < 0 ? null : requestedArgs[slotIndex].includes("=") ? requestedArgs[slotIndex].split("=")[1] : requestedArgs[slotIndex + 1];
const slot = slotValue == null ? null : Number(slotValue);
if (slot !== null && !(Number.isInteger(slot) && slot >= 1 && slot <= 4)) {
  console.error(`[WriteLoop mobile] --slot must be 1..4, got ${slotValue}`);
  process.exit(1);
}
const metroPort = slot === null ? 8081 : 8080 + slot;
const positional = requestedArgs.filter(
  (argument, index) => !argument.startsWith("--") && !(slotIndex >= 0 && !requestedArgs[slotIndex].includes("=") && index === slotIndex + 1)
);
const mode = positional[0] ?? "local";
const clearCache = requestedArgs.includes("--clear");

const modes = {
  local: {
    label: "local Spring Boot backend",
    preferIpv4Localhost: true,
    adbReversePorts: [
      [8081, 8081]
    ],
    expoArgs: ["expo", "start", "--dev-client", "--localhost"],
    env: {
      EXPO_PUBLIC_API_BASE_URL: "http://localhost:8080",
      EXPO_PUBLIC_API_BASE_URL_ANDROID: "http://10.0.2.2:8080",
      EXPO_PUBLIC_API_BASE_URL_IOS: "http://localhost:8080"
    }
  },
  "local-nginx": {
    label: "local Docker/Nginx backend",
    preferIpv4Localhost: true,
    adbReversePorts: [
      [8081, 8081]
    ],
    expoArgs: ["expo", "start", "--dev-client", "--localhost"],
    env: {
      EXPO_PUBLIC_API_BASE_URL: "http://localhost",
      EXPO_PUBLIC_API_BASE_URL_ANDROID: "http://10.0.2.2",
      EXPO_PUBLIC_API_BASE_URL_IOS: "http://localhost"
    }
  },
  "device-nginx": {
    label: "local Docker/Nginx backend via USB device",
    preferIpv4Localhost: true,
    adbReversePorts: [
      [8080, 80],
      [8081, 8081]
    ],
    expoArgs: ["expo", "start", "--dev-client", "--localhost"],
    env: {
      EXPO_PUBLIC_API_BASE_URL: "http://localhost:8080",
      EXPO_PUBLIC_API_BASE_URL_ANDROID: "http://localhost:8080",
      EXPO_PUBLIC_API_BASE_URL_IOS: "http://localhost"
    }
  },
  prod: {
    label: "production backend",
    preferIpv4Localhost: true,
    adbReversePorts: [
      [8081, 8081]
    ],
    expoArgs: ["expo", "start", "--dev-client", "--localhost"],
    env: {
      EXPO_PUBLIC_API_BASE_URL: "https://api.writeloop.kr",
      EXPO_PUBLIC_API_BASE_URL_ANDROID: "https://api.writeloop.kr",
      EXPO_PUBLIC_API_BASE_URL_IOS: "https://api.writeloop.kr"
    }
  }
};

if (helpRequested || !modes[mode]) {
  console.log("Usage: node scripts/start-with-api-env.js <local|local-nginx|device-nginx|prod> [--clear] [--slot <1-4>]");
  console.log("");
  console.log("local       Android emulator -> http://10.0.2.2:8080");
  console.log("local-nginx Android emulator -> http://10.0.2.2");
  console.log("device-nginx Android physical device over USB -> http://localhost:8080");
  console.log("prod        Android/iOS -> https://api.writeloop.kr");
  console.log("");
  console.log("--slot N    Metro on port 8080+N for dev app slot N (install it with: node scripts/install-dev-slot.js N)");
  process.exit(helpRequested ? 0 : 1);
}

const selected = modes[mode];
const expoArgs = [...(selected.expoArgs ?? ["expo", "start", "--dev-client", "--lan"])];
if (clearCache) {
  expoArgs.push("--clear");
}
if (slot !== null) {
  expoArgs.push("--port", String(metroPort));
}

function resolveAdbCommand() {
  const executable = process.platform === "win32" ? "adb.exe" : "adb";
  const candidateRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.platform === "win32" && process.env.LOCALAPPDATA
      ? join(process.env.LOCALAPPDATA, "Android", "Sdk")
      : ""
  ].filter(Boolean);

  for (const root of candidateRoots) {
    const candidate = join(root, "platform-tools", executable);
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return executable;
}

function setupAdbReverse(ports) {
  if (!ports?.length) {
    return;
  }

  const adbCommand = resolveAdbCommand();
  ports.forEach((mapping) => {
    const [devicePort, hostPort] = Array.isArray(mapping) ? mapping : [mapping, mapping];
    const result = spawnSync(adbCommand, ["reverse", `tcp:${devicePort}`, `tcp:${hostPort}`], {
      stdio: "inherit",
      shell: false
    });

    if (result.status !== 0) {
      console.warn(
        `[WriteLoop mobile] adb reverse tcp:${devicePort} tcp:${hostPort} failed. ` +
          "Check USB debugging and device connection."
      );
    }
  });
}

// 슬롯이면 Metro 포트(8081)를 그 슬롯의 포트로 바꿔 잇는다. API 포트(8080 등)는 그대로다
setupAdbReverse(
  slot === null
    ? selected.adbReversePorts
    : selected.adbReversePorts.map((mapping) => (Array.isArray(mapping) && mapping[0] === 8081 ? [metroPort, metroPort] : mapping))
);

const env = {
  ...process.env,
  ...selected.env
};
if (selected.preferIpv4Localhost && !env.NODE_OPTIONS?.includes("--dns-result-order=ipv4first")) {
  env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --dns-result-order=ipv4first`.trim();
}
const npxCommand = process.platform === "win32" ? "npx" : "npx";

console.log(`[WriteLoop mobile] API mode: ${mode} (${selected.label})`);
console.log(`[WriteLoop mobile] Android API: ${selected.env.EXPO_PUBLIC_API_BASE_URL_ANDROID}`);
if (slot !== null) {
  console.log(`[WriteLoop mobile] Dev app slot ${slot}: ${slot === 1 ? "kr.writeloop.dev" : `kr.writeloop.dev${slot}`}, Metro port ${metroPort}`);
}

const child = spawn(
  npxCommand,
  expoArgs,
  {
    stdio: "inherit",
    env,
    shell: process.platform === "win32"
  }
);

child.on("exit", (code) => {
  process.exit(code ?? 0);
});

child.on("error", (error) => {
  console.error(error);
  process.exit(1);
});
