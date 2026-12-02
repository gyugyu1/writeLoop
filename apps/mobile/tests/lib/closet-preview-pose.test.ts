// 옷장 미리보기 카메라 구도. 3D 모듈은 불러오지 않고 구도 계산(closetPreviewPose)만 본다.
jest.mock("@react-three/fiber/native", () => ({ Canvas: () => null, useFrame: jest.fn(), useThree: jest.fn() }));
jest.mock("three", () => ({}));
jest.mock("@/components/lobby3d/lobby3d-character", () => ({ Character: () => null, CharacterErrorBoundary: () => null, MODEL_SCALE: 2.27 }));
jest.mock("@/lib/lobby3d/engine", () => ({ LobbySim: class {} }));

import { closetPreviewPose } from "@/components/home/closet-preview";

const SCALE = 2.27;
const FOV = 30;
/** 카메라가 거리 z에서 세로로 담는 높이 */
const visibleHeight = (z: number) => 2 * z * Math.tan((FOV / 2) * (Math.PI / 180));

describe("closetPreviewPose", () => {
  it("기본값은 옷장 화면의 전신 구도 그대로다", () => {
    expect(closetPreviewPose()).toEqual({ y: SCALE * 0.62, z: 7.2, look: SCALE * 0.48 });
    expect(closetPreviewPose("full")).toEqual(closetPreviewPose());
  });

  it("face는 전신보다 훨씬 가깝고 머리 높이를 바라본다", () => {
    const full = closetPreviewPose("full");
    const face = closetPreviewPose("face");
    expect(face.z / full.z).toBeGreaterThanOrEqual(0.4);
    expect(face.z / full.z).toBeLessThanOrEqual(0.52);
    expect(face.look).toBeGreaterThan(SCALE * 0.7);
  });

  it("face는 가장 높은 올림머리(1.07)와 가장 긴 머리(0.48)를 모델 크기 비율로 모두 담는다", () => {
    const { z, look } = closetPreviewPose("face");
    const half = visibleHeight(z) / 2;
    expect(look + half).toBeGreaterThan(SCALE * 1.07);
    expect(look - half).toBeLessThan(SCALE * 0.48);
  });

  it("upper는 face와 full 사이 거리이고 머리 윗부분과 팔(허리 높이)을 함께 담는다", () => {
    const full = closetPreviewPose("full");
    const face = closetPreviewPose("face");
    const upper = closetPreviewPose("upper");
    expect(upper.z).toBeGreaterThan(face.z);
    expect(upper.z).toBeLessThan(full.z);
    expect(upper.z / full.z).toBeGreaterThanOrEqual(0.6);
    expect(upper.z / full.z).toBeLessThanOrEqual(0.7);
    const half = visibleHeight(upper.z) / 2;
    expect(upper.look + half).toBeGreaterThan(SCALE * 1.07);
    expect(upper.look - half).toBeLessThan(SCALE * 0.2);
  });
});
