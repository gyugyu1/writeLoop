// 시험 환경에서는 로비 버튼의 쉬는 동안 움직임(끝없는 반복 애니메이션)을 꺼 둔다.
// jest는 네이티브 애니메이션을 JS로 흉내 내고 requestAnimationFrame이 setTimeout(0)이라, 가짜 시계를 많이 흘리는
// 로비 시험이 몇 배 느려진다. 움직임의 시작·멈춤을 보는 시험은 setLobbyHudIdleMotionAllowed(true)로 켠다.
/* global require */
require("../../src/components/lobby-hud/use-hud-motion").setLobbyHudIdleMotionAllowed(false);
