// 시험 환경에서는 로비 버튼의 쉬는 동안 움직임(끝없는 반복 애니메이션)을 꺼 둔다.
// jest는 네이티브 애니메이션을 JS로 흉내 내고 requestAnimationFrame이 setTimeout(0)이라, 가짜 시계를 많이 흘리는
// 로비 시험이 몇 배 느려진다. 움직임의 시작·멈춤을 보는 시험은 setLobbyHudIdleMotionAllowed(true)로 켠다.
/* global require */
require("../../src/components/lobby-hud/use-hud-motion").setLobbyHudIdleMotionAllowed(false);
// 도장 카드 기다림 말풍선의 라룹이 갸웃(끝없는 반복)도 같은 이유로 꺼 둔다. 켜는 시험은 setCardIdleMotionAllowed(true)
require("../../src/components/loop-card/card-motion").setCardIdleMotionAllowed(false);

// 화면 단위 시험은 네이티브 페인트 없이 돈다. 부팅 순서 시험은 실제 프레임 예약을 사용한다.
jest.mock("@/components/launch-loading", () => ({
  ...jest.requireActual("@/components/launch-loading"),
  __esModule: true,
  afterNextPaint(work) {
    let active = true;
    void Promise.resolve().then(() => { if (active) work(); });
    return () => { active = false; };
  }
}));
