// 앱이 소리를 낼 때 쓰는 오디오 모드(배경음악·발소리가 함께 쓴다).
// 무음 스위치를 켜면 소리를 내지 않고, 다른 앱의 소리는 끊지 않고 섞는다. 백그라운드에서는 틀지 않는다.
export const APP_AUDIO_MODE = { playsInSilentMode: false, interruptionMode: "mixWithOthers", shouldPlayInBackground: false } as const;
