// 라룹이 펫 3D(src/components/lobby3d/lobby3d-pet.tsx)는 three 예제 모듈(ESM: GLTFLoader·SkeletonUtils)을 불러와 Jest에서 그대로 돌지 않는다.
// 로비 화면·3D 장면 시험은 3D 부분을 저마다 가짜로 두는데, 펫은 모든 장면에 붙으므로 여기서 한 번에 "펫 모델을 아직 불러오지 않은 모습"
// (아무것도 그리지 않고 손잡이도 없다)으로 깐다. 펫 그리기를 보는 시험은 jest.unmock으로 진짜를 쓰고 three 예제 모듈을 가짜로 둔다.
/* global jest */
jest.mock("@/components/lobby3d/lobby3d-pet", () => ({
  __esModule: true,
  PET_MODEL_ASSET: "writeloop.glb",
  Pet: () => null,
  PetErrorBoundary: ({ children }) => children
}));
