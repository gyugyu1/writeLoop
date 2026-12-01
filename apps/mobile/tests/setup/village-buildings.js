// 마을에 따로 놓는 건물(src/components/lobby3d/village-buildings.ts: 미용실·메이크업 숍)은 모델 파일(.glb)을 require해 Jest에서 그대로 풀 수 없다.
// 마을 그리기·미리 읽기를 보는 테스트는 저마다 마을 모델만 가짜로 주므로, 여기서 한 번에 "따로 놓는 건물 없음"(읽을 파일 없음, 놓을 건물 없음)으로 깐다.
// 배치 계산(placeSeparateBuilding)과 건물 목록은 진짜를 쓴다. 따로 놓는 건물을 보는 테스트는 jest.unmock으로 진짜를 쓴다.
// 읽은 모델 목록은 늘 같은 빈 배열이다(앱의 훅처럼, 렌더마다 새 배열이면 마을 모델을 매번 다시 만든다).
/* global jest */
jest.mock("@/components/lobby3d/village-buildings", () => {
  const none = [];
  return {
    ...jest.requireActual("@/components/lobby3d/village-buildings"),
    separateVillageBuildingAssets: () => [],
    useSeparateBuildingGltfs: () => none,
    buildSeparateBuildings: () => []
  };
});
