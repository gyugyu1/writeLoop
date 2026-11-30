// 진동(expo-haptics)은 네이티브 모듈이라 시험 환경에 없다. 도장 칸(src/components/loop-card/stamp-row.tsx)이 도장을 찍을 때 부르므로,
// 그 화면을 그리는 시험이 모두 필요로 한다. 부른 것만 기록하는 대역을 모든 시험에 깐다.
/* global jest */
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy", Soft: "soft", Rigid: "rigid" },
  NotificationFeedbackType: { Success: "success", Warning: "warning", Error: "error" }
}));
