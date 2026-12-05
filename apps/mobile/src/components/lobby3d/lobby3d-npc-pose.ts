import type { NeighborId } from "@/lib/lobby3d/neighbor-house";

// 마을 이웃 NPC의 절차적 본 자세(GLB를 다시 만들지 않는다). 다섯 이웃 GLB는 같은 18본 계층이고 모든 뼈의 쉬는 자세 회전이 0이라
// 뼈의 지역 축이 모델 축과 같다: +Z 앞, +Y 위, +X 몸 왼쪽.
//   허벅지(leg_*)를 X축으로 −90°면 앞으로 들리고, 정강이(shin_*)를 +90°면 다시 아래로 꺾인다(앉기).
//   팔(arm_*)을 X축 음수로 돌리면 앞으로, 오른팔 Z 음수·왼팔 Z 양수면 옆(바깥)으로 든다.
//   몸통(spine)·머리(head)를 X축 양수로 돌리면 앞으로 숙이고, 음수면 뒤로 젖혀 위를 본다.
// 자세는 클립 동작(Idle 등) 위에 뼈 지역 회전으로 곱해 얹는다(buildNpc의 setPoses). 무게(0~1)로 섞어 들어가고 나온다.

export const POSE_BONES = [
  "hips", "spine", "head", "leg_l", "leg_r", "shin_l", "shin_r", "arm_l", "arm_r", "forearm_l", "forearm_r", "hand_l", "hand_r"
] as const;
export type PoseBone = (typeof POSE_BONES)[number];

/** 뼈 하나의 지역 회전(라디안, XYZ 차례). */
export interface BoneTurn {
  x?: number;
  y?: number;
  z?: number;
}

/** 절차적 자세 하나. */
export interface NpcPose {
  bones: Partial<Record<PoseBone, BoneTurn>>;
  /** 엉덩이를 이만큼 내린다(세계 m, 음수면 올린다). 앉기·굴신. */
  hipsDrop?: number;
}

/** 무게를 붙인 자세(여럿을 차례로 얹는다). */
export interface PoseLayer {
  pose: NpcPose;
  weight: number;
}

/** 마을 벤치(lobby-village.glb, 1.3배) 실측: 좌석 윗면 높이, 앞 끝(가운데에서 앞으로), 앉은 몸 가운데(엉덩이)를 둘 앞쪽 거리(m). */
export const BENCH_SEAT = {
  height: 0.6,
  frontEdge: 0.33,
  /** 엉덩이 관절이 좌석 윗면보다 이만큼 위다(엉덩이 살 두께). */
  hipsAbove: 0.1,
  /** 엉덩이(모델 원점)를 벤치 가운데에서 앞으로 이만큼 둔다(등받이 −0.17에 등이 닿고 무릎이 앞 끝에 온다). */
  forward: 0.04
} as const;

const TWO_PI = Math.PI * 2;
const wave = (t: number, period: number, phase = 0) => Math.sin((t / period) * TWO_PI + phase);
/** 0~1 사이를 부드럽게(양 끝에서 천천히). */
const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/**
 * 벤치에 앉은 자세. standHips는 서 있을 때 엉덩이 관절 높이(세계 m)로, 엉덩이가 좌석 윗면 + hipsAbove에 오도록 내리거나 올린다.
 * t초에 따라 두 발을 번갈아 살랑 흔든다(짧은 다리가 좌석 앞에서 달랑거린다).
 */
export function sitPose(standHips: number, t: number, reduceMotion = false): NpcPose {
  const swing = reduceMotion ? 0 : 0.14;
  return {
    // 다리가 짧아 서 있는 엉덩이가 좌석보다 낮은 이웃(헤이즐·루나)은 음수라 엉덩이를 들어 올린다(발이 달랑거린다)
    hipsDrop: standHips - (BENCH_SEAT.height + BENCH_SEAT.hipsAbove),
    bones: {
      leg_l: { x: -1.5, z: 0.06 },
      leg_r: { x: -1.5, z: -0.06 },
      shin_l: { x: 1.38 + swing * wave(t, 1.6) },
      shin_r: { x: 1.38 + swing * wave(t, 1.6, Math.PI) },
      // 등받이에 살짝 기대고, 두 손은 무릎 위에
      spine: { x: -0.06 },
      arm_l: { x: -0.42, z: -0.12 },
      arm_r: { x: -0.42, z: 0.12 }
    }
  };
}

/** 이웃별 취미 동작이 하는 일(설명·테스트용). */
export const HOBBY_KINDS: Record<NeighborId, string> = {
  kyle: "stretch",
  luna: "skySway",
  milo: "sniff",
  hazel: "plants",
  oliver: "clouds"
};

/**
 * 이웃별 취미 동작(t는 취미를 시작하고 지난 초). 동작 줄이기면 흔들림 없이 멈춘 자세만 둔다.
 * - 카일: 제자리 체조(두 팔을 머리 위로 교차해 올렸다 내리고, 리듬에 맞춰 무릎을 굽혔다 편다)
 * - 루나: 하늘을 올려다보며 음악 리듬에 맞춰 고개·상체를 살랑 흔든다
 * - 마일로: 기분 좋게 코를 들어 냄새를 맡고 끄덕이며 두 손을 들썩인다(간식·빵 생각)
 * - 헤이즐: 몸을 살짝 숙여 식물(나무·화단·분수 둘레)을 들여다보고, 두 손은 뒤로 모은다
 * - 올리버: 손차양을 하고 하늘 구름을 둘러보다가, 왼손에 든 편지(길)를 내려다본다
 */
export function hobbyPose(id: NeighborId, t: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  switch (id) {
    case "kyle": {
      // 2.4초 주기로 팔을 올렸다 내리고, 그 사이 0.6초 박자로 굴신
      const up = reduceMotion ? 1 : smooth(0.5 + 0.75 * wave(t, 2.4, -Math.PI / 2));
      const bend = m * Math.max(0, wave(t, 1.2)) * 0.5;
      return {
        hipsDrop: 0.1 * bend,
        bones: {
          arm_l: { x: -2.75 * up, z: 0.15 - 0.45 * up },
          arm_r: { x: -2.75 * up, z: -0.15 + 0.45 * up },
          forearm_l: { x: -0.25 * up },
          forearm_r: { x: -0.25 * up },
          spine: { x: -0.08 * up },
          head: { x: -0.18 * up },
          leg_l: { x: -0.45 * bend },
          leg_r: { x: -0.45 * bend },
          shin_l: { x: 0.9 * bend },
          shin_r: { x: 0.9 * bend }
        }
      };
    }
    case "luna": {
      const sway = m * wave(t, 1.6);
      return {
        bones: {
          head: { x: -0.42, z: 0.16 * sway },
          spine: { x: -0.1, z: 0.1 * sway },
          arm_l: { x: -0.15, z: 0.32 + 0.1 * sway },
          arm_r: { x: -0.15, z: -0.32 + 0.1 * sway },
          forearm_l: { x: -0.35 },
          forearm_r: { x: -0.35 }
        }
      };
    }
    case "milo": {
      // 코를 들어 킁킁(0.5초) 하다가 끄덕, 두 손은 가슴 앞에서 들썩
      const sniff = m * wave(t, 0.5);
      const hop = m * Math.abs(wave(t, 0.7));
      return {
        hipsDrop: 0.03 * hop,
        bones: {
          head: { x: -0.22 + 0.16 * sniff },
          spine: { x: -0.05 + 0.04 * sniff },
          arm_l: { x: -0.85 - 0.18 * hop, z: -0.12 },
          arm_r: { x: -0.85 - 0.18 * hop, z: 0.12 },
          forearm_l: { x: -1.05 },
          forearm_r: { x: -1.05 }
        }
      };
    }
    case "hazel": {
      const tilt = m * wave(t, 3.2);
      return {
        bones: {
          spine: { x: 0.42 },
          head: { x: 0.32, z: 0.18 * tilt, y: 0.12 * tilt },
          arm_l: { x: 0.45, z: 0.12 },
          arm_r: { x: 0.45, z: -0.12 },
          forearm_l: { x: -0.4 },
          forearm_r: { x: -0.4 }
        }
      };
    }
    case "oliver": {
      // 앞 절반은 하늘(손차양, 고개를 좌우로), 뒤 절반은 편지를 내려다본다. 6초 주기로 부드럽게 오간다
      const sky = reduceMotion ? 1 : smooth(0.5 + 0.9 * wave(t, 6, Math.PI / 2));
      const scan = m * wave(t, 3);
      const letter = 1 - sky;
      return {
        bones: {
          head: { x: -0.45 * sky + 0.3 * letter, y: 0.38 * scan * sky },
          spine: { x: -0.06 * sky + 0.08 * letter },
          arm_r: { x: -2.05 * sky - 0.6 * letter, z: 0.32 * sky },
          forearm_r: { x: -1.25 * sky - 0.7 * letter },
          arm_l: { x: -0.85 * letter, z: -0.1 * letter },
          forearm_l: { x: -0.9 * letter }
        }
      };
    }
  }
}


/** 우산을 쥔 오른팔: 펴서 머리 위로 든 자세(open)와, 대화 중 어깨 뒤로 젖혀 멘 자세(shoulder). */
export const UMBRELLA_ARM: Record<"open" | "shoulder", NpcPose> = {
  open: { bones: { arm_r: { x: -1.05, z: 0.18 }, forearm_r: { x: -1.0 } } },
  shoulder: { bones: { arm_r: { x: -0.5, z: 0.12 }, forearm_r: { x: -1.25 } } }
};
