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
  // 화면 조작 시험에서는 방 준비 신호 뒤 크림 페이드를 즉시 끝낸다. 페이드 수명을 보는 시험은 실제 모듈을 쓴다.
  RoomLaunchCover(props) {
    const React = jest.requireActual("react");
    const { RoomLaunchCover } = jest.requireActual("@/components/launch-loading");
    return React.createElement(RoomLaunchCover, { ...props, reduceMotion: true });
  },
  afterNextPaint(work) {
    let active = true;
    void Promise.resolve().then(() => { if (active) work(); });
    return () => { active = false; };
  }
}));

// 로딩 화면 문구는 실제 앱에서 무작위로 고르지만, 화면 시험(스냅숏 포함)은 늘 같은 문구가 나오게 풀의 앞에서부터 차례로 고른다.
// 무작위 선택·연속 중복 방지·교체 타이머는 tests/components/launch-loading.test.tsx가 실제 모듈로 확인한다.
jest.mock("@/components/launch-loading-messages", () => {
  const actual = jest.requireActual("@/components/launch-loading-messages");
  return {
    ...actual,
    __esModule: true,
    currentLaunchMessage() {
      return actual.launchLoadingMessages[0];
    },
    nextLaunchMessage(previous = null) {
      return actual.launchLoadingMessages.find((message) => message !== previous);
    }
  };
});
