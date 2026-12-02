import { Canvas, useFrame, useThree } from "@react-three/fiber/native";
import { Suspense, useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import * as THREE from "three";
import { Character, CharacterErrorBoundary, MODEL_SCALE, type CharacterHandle, type ToonKit } from "@/components/lobby3d/lobby3d-character";
import { LobbySim } from "@/lib/lobby3d/engine";
import { LAROOP_HEIGHT } from "@/lib/lobby3d/player";
import type { AppearanceValue } from "@/lib/lobby3d/appearance";
import type { WearLook, WearState } from "@/lib/lobby3d/wear";

// 옷장 화면·외모 고르기 창 위쪽의 플레이어 미리보기: 따로 그리는 작은 3D 장면에 플레이어만 크게, 정면으로 세운다.
// 좌우로 끌면 몸을 돌리고, 손을 떼면 그 방향에 머문다. 동작 줄이기면 숨 쉬는 동작을 멈춘다.
// 옷장 화면이 이 파일을 열 때만 불러온다(require). 3D 모듈을 시험 환경에서 불러오지 않게 하려는 것이다.

/** 배경(방과 어울리는 따뜻한 단색). */
const BACKGROUND = "#F3E2CB";
/** 끈 거리(px)당 도는 각도(라디안). 화면 폭을 한 번 끌면 대략 한 바퀴 반. */
const TURN_PER_PX = 0.012;

/**
 * 카메라 구도. full은 옷장 화면의 전신, face는 눈·코·머리 모양을 보는 머리 확대, upper는 머리색·피부색을 보는 상반신.
 * 모델 높이를 1로 보았을 때 머리는 0.58~1.0, 머리 장식(올림머리)은 1.07까지, 긴 머리는 0.48까지, 쌍꼬리는 좌우 ±0.36이다.
 * face는 세로 0.40~1.16을 담아 가장 높은(올림머리)·가장 긴 머리도 잘리지 않는다
 */
export type ClosetPreviewFocus = "full" | "face" | "upper";

const DISTANCE = 7.2 * (MODEL_SCALE / LAROOP_HEIGHT);

/** 구도마다 카메라 높이(y), 거리(z), 바라보는 높이(look)다. 높이는 모델 크기(MODEL_SCALE)에 비례한다 */
export function closetPreviewPose(focus: ClosetPreviewFocus = "full"): { y: number; z: number; look: number } {
  switch (focus) {
    case "face":
      return { y: MODEL_SCALE * 0.82, z: DISTANCE * 0.46, look: MODEL_SCALE * 0.78 };
    case "upper":
      return { y: MODEL_SCALE * 0.7, z: DISTANCE * 0.62, look: MODEL_SCALE * 0.62 };
    default:
      return { y: MODEL_SCALE * 0.62, z: DISTANCE, look: MODEL_SCALE * 0.48 };
  }
}

export interface ClosetPreviewProps {
  wear: WearState;
  /** 부위 일곱마다 입은 아이템 종류(모델·색을 고른다). */
  look?: WearLook | null;
  /** 동작 줄이기: 숨 쉬는 동작을 멈춘다. */
  reduceMotion: boolean;
  /** 보일 외모(고르는 중인 외모). 없으면 지금 플레이어 외모다. */
  appearance?: AppearanceValue | null;
  /** 화면 읽기 이름(없으면 옷장 미리보기 이름). */
  accessibilityLabel?: string;
  /** 카메라 구도(기본 full: 옷장 화면 그대로의 전신). 외모 고르기 창은 탭에 따라 face·upper로 바꾼다 */
  focus?: ClosetPreviewFocus;
}

/** 라룹이와 같은 카툰 명암 3단. */
function toonKit(): ToonKit {
  const tones = [150, 210, 255];
  const data = new Uint8Array(tones.length * 4);
  tones.forEach((tone, i) => data.set([tone, tone, tone, 255], i * 4));
  const gradient = new THREE.DataTexture(data, tones.length, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return { gradient, toonMaterials: [] };
}

function PreviewScene({ wear, look, reduceMotion, appearance, focus = "full", heading }: ClosetPreviewProps & { heading: MutableRefObject<number> }) {
  const kit = useMemo(toonKit, []);
  const sim = useMemo(() => new LobbySim({ x: 0, z: 0, reduceMotion }), [reduceMotion]);
  const handle = useRef<CharacterHandle | null>(null);
  // 조명(방과 같은 세기)과 발밑 그림자
  const stage = useMemo(() => {
    const group = new THREE.Group();
    group.add(new THREE.AmbientLight(0xffffff, 1.35));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, 5);
    group.add(sun);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 32),
      new THREE.MeshBasicMaterial({ color: 0x5a3a22, transparent: true, opacity: 0.18, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    shadow.scale.set(1, 0.7, 1);
    group.add(shadow);
    return group;
  }, []);
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    scene.background = new THREE.Color(BACKGROUND);
  }, [scene]);
  // 지금 카메라 구도. 탭을 바꾸면 목표 구도로 부드럽게 다가가고(동작 줄이기면 바로 바뀐다), 첫 구도는 Canvas가 이미 잡아 둔다
  const pose = useRef(closetPreviewPose(focus));
  useFrame(({ clock, camera }, dt) => {
    const target = closetPreviewPose(focus);
    const ease = reduceMotion ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 9);
    const now = pose.current;
    now.y += (target.y - now.y) * ease;
    now.z += (target.z - now.z) * ease;
    now.look += (target.look - now.look) * ease;
    camera.position.set(0, now.y, now.z);
    camera.lookAt(0, now.look, 0);
    sim.heading = heading.current;
    handle.current?.update(sim, reduceMotion ? 0 : Math.min(dt, 0.1), clock.elapsedTime);
  });
  return (
    <>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <primitive object={stage} />
      <CharacterErrorBoundary>
        <Suspense fallback={null}>
          <Character kit={kit} outline={1} handleRef={handle} wear={wear} look={look} appearance={appearance} />
        </Suspense>
      </CharacterErrorBoundary>
    </>
  );
}

export default function ClosetPreview({ wear, look, reduceMotion, appearance, accessibilityLabel, focus = "full" }: ClosetPreviewProps) {
  const heading = useRef(0);
  // Canvas의 처음 카메라(만든 뒤 구도 변화는 PreviewScene이 부드럽게 맡는다. 값이 바뀌어 카메라를 다시 만들지 않게 처음 값을 둔다)
  const firstPose = useRef(closetPreviewPose(focus)).current;
  const start = useRef(0);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.current = heading.current;
        },
        onPanResponderMove: (_event, gesture) => {
          heading.current = start.current + gesture.dx * TURN_PER_PX;
        }
      }),
    []
  );
  return (
    <View style={styles.fill} {...pan.panHandlers} accessibilityLabel={accessibilityLabel ?? "내 캐릭터 미리보기. 좌우로 끌면 돌아요"}>
      <Canvas
        style={styles.fill}
        camera={{ position: [0, firstPose.y, firstPose.z], fov: 30, near: 0.3, far: 50 }}
        gl={{ antialias: true }}
      >
        <PreviewScene wear={wear} look={look} reduceMotion={reduceMotion} appearance={appearance} focus={focus} heading={heading} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: BACKGROUND }
});
