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

/**
 * 벤치(가운데 x·z, 정면 heading 라디안)에 앉은 이웃의 실제 바닥 자리(엉덩이)와 정면 방향. 산책 상태의 자리(roamer.x·z)는
 * 벤치 앞 서는 자리(ROAM.benchApproach 1.3칸 앞)라, 대화 카메라·마주 보기는 이 자리를 써야 앉은 이웃이 화면에 담긴다.
 */
export function benchSeatPoint(bench: { x: number; z: number; heading: number; seatForward?: number }): { x: number; z: number; facing: number } {
  // 소품 좌석(캠핑 의자·통나무 스툴)은 좌석마다 엉덩이를 둘 앞쪽 거리가 다르다(없으면 광장 벤치 값)
  const forward = bench.seatForward ?? BENCH_SEAT.forward;
  return {
    x: bench.x + Math.sin(bench.heading) * forward,
    z: bench.z + Math.cos(bench.heading) * forward,
    facing: bench.heading
  };
}

const TWO_PI = Math.PI * 2;
const wave = (t: number, period: number, phase = 0) => Math.sin((t / period) * TWO_PI + phase);
/** 0~1 사이를 부드럽게(양 끝에서 천천히). */
const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/** 앉는 좌석 모양: 윗면 높이(m)와 등받이 여부. 주지 않으면 광장 벤치(0.6m, 등받이 있음). */
export interface SeatShape {
  seatHeight: number;
  backSupport: boolean;
}

/**
 * 벤치·의자·스툴에 앉은 자세. standHips는 서 있을 때 엉덩이 관절 높이(세계 m)로, 엉덩이가 좌석 윗면 + hipsAbove에 오도록 내리거나 올린다.
 * t초에 따라 두 발을 번갈아 살랑 흔든다(짧은 다리가 좌석 앞에서 달랑거린다). 등받이가 없는 스툴은 기대지 않고 허리를 곧게 세운다.
 */
export function sitPose(standHips: number, t: number, reduceMotion = false, seat?: SeatShape): NpcPose {
  const swing = reduceMotion ? 0 : 0.14;
  const height = seat?.seatHeight ?? BENCH_SEAT.height;
  const leans = seat?.backSupport ?? true;
  return {
    // 다리가 짧아 서 있는 엉덩이가 좌석보다 낮은 이웃(헤이즐·루나)은 음수라 엉덩이를 들어 올린다(발이 달랑거린다)
    hipsDrop: standHips - (height + BENCH_SEAT.hipsAbove),
    bones: {
      leg_l: { x: -1.5, z: 0.06 },
      leg_r: { x: -1.5, z: -0.06 },
      shin_l: { x: 1.38 + swing * wave(t, 1.6) },
      shin_r: { x: 1.38 + swing * wave(t, 1.6, Math.PI) },
      // 등받이가 있으면 살짝 기대고, 스툴이면 허리를 곧게 세워 조금 앞으로. 두 손은 무릎 위에
      spine: { x: leans ? -0.06 : 0.05 },
      arm_l: { x: leans ? -0.42 : -0.5, z: -0.12 },
      arm_r: { x: leans ? -0.42 : -0.5, z: 0.12 }
    }
  };
}

/**
 * 불 쬐기(돌 화덕 앞): 상체를 앞으로 기울여 불을 내려다보고, 두 손을 불 쪽으로 내민 채 손바닥을 비빈다.
 * 1.1초 주기로 두 손이 엇갈려 비비고, 7초마다 잠깐 손바닥을 펴 불에 쬔다(동작 줄이기면 손을 내민 채 멈춘다).
 */
export function warmHandsPose(t: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  const rub = m * wave(t, 1.1);
  // 0~1: 손바닥을 펴 쬐는 정도(7초 주기의 뒤쪽 2초)
  const phase = (t % 7) / 7;
  const spread = m * smooth((phase - 0.68) / 0.08) * (1 - smooth((phase - 0.92) / 0.08));
  return {
    bones: {
      spine: { x: 0.2 },
      head: { x: 0.16 + 0.04 * m * wave(t, 5) },
      arm_l: { x: -1.05 + 0.05 * rub, z: -0.22 + 0.2 * spread },
      arm_r: { x: -1.05 - 0.05 * rub, z: 0.22 - 0.2 * spread },
      forearm_l: { x: -0.35, y: 0.12 * rub },
      forearm_r: { x: -0.35, y: 0.12 * rub },
      hand_l: { y: 0.25 * rub - 0.3 * spread },
      hand_r: { y: 0.25 * rub + 0.3 * spread }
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

// ---------- 느긋한 활동(2026-12-06): 벤치 멍 때리기·책 읽기, 낚시, 물주기, 조깅 ----------
// 벤치 두 자세는 앉은 자세(sitPose) 위에 얹고, 나머지는 서 있는(Idle·Walk) 클립 위에 얹는다. 동작 줄이기면 흔들림 없이 멈춘 자세만 둔다.

/**
 * 벤치에서 멍 때리기: 느긋한 호흡(4.2초)으로 상체가 오르내리고, 두 손은 좌석 옆을 짚어 몸을 살짝 젖히며,
 * 가끔(약 14초 주기) 천천히 하늘을 올려다보거나 좌우를 둘러본다.
 */
export function daydreamPose(t: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  const breath = m * wave(t, 4.2);
  // 14초 주기 앞부분은 하늘, 뒷부분은 좌우로 천천히
  const sky = m * smooth(0.5 + 0.8 * wave(t, 14, Math.PI / 2));
  const look = m * wave(t, 9.5) * (1 - sky);
  return {
    bones: {
      spine: { x: -0.1 - 0.035 * breath },
      head: { x: -0.08 - 0.32 * sky + 0.02 * breath, y: 0.45 * look, z: 0.06 * look },
      // 두 손은 좌석 옆을 짚는다(팔을 살짝 뒤·바깥으로)
      arm_l: { x: 0.5, z: 0.32 },
      arm_r: { x: 0.5, z: -0.32 },
      forearm_l: { x: -0.15 },
      forearm_r: { x: -0.15 }
    }
  };
}

/** 책장 넘기기 간격(초)과 넘기는 동작 길이(초). */
export const PAGE_TURN = { every: 7, length: 1.1 } as const;

/** 책장 넘기는 정도(0~1): every초마다 length초 동안 오른손이 오른쪽에서 왼쪽으로 살짝 쓸었다 돌아온다. */
export function pageTurn(t: number): number {
  const k = (t % PAGE_TURN.every) - (PAGE_TURN.every - PAGE_TURN.length);
  if (k <= 0) return 0;
  return Math.sin((k / PAGE_TURN.length) * Math.PI);
}

/**
 * 벤치에서 책 읽기: 두 손을 가슴 앞으로 모아 책을 들고(앉은 자세의 팔 위에 더 든다), 고개를 살짝 숙여 읽는다.
 * 가끔 책장을 넘기듯 오른손이 안쪽으로 쓸고, 고개도 따라 조금 움직인다.
 */
export function readPose(t: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  const turnK = m * pageTurn(t);
  const nod = m * wave(t, 5.3);
  return {
    bones: {
      spine: { x: 0.1 },
      head: { x: 0.36 + 0.04 * nod, y: -0.12 * turnK },
      arm_l: { x: -0.5, z: -0.2 },
      arm_r: { x: -0.5 - 0.15 * turnK, z: 0.2 + 0.25 * turnK },
      forearm_l: { x: -1.1 },
      forearm_r: { x: -1.1 - 0.2 * turnK }
    }
  };
}

/**
 * 낚시: 오른손으로 낚싯대를 앞으로 내밀어 쥐고 왼손은 손잡이 아래를 받친다. 몸은 바다를 보고 느긋하게 숨 쉰다.
 * bite(0~1)는 찌가 잠길 때: 살짝 놀라 상체를 젖히고 두 팔로 낚싯대를 들어 올려 당긴다.
 */
export function fishPose(t: number, bite: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  const breath = m * wave(t, 4);
  const b = Math.min(1, Math.max(0, bite));
  return {
    bones: {
      spine: { x: 0.04 - 0.16 * b + 0.02 * breath },
      head: { x: 0.12 - 0.22 * b },
      arm_r: { x: -0.75 - 0.6 * b, z: 0.12 },
      forearm_r: { x: -0.45 - 0.3 * b },
      arm_l: { x: -0.7 - 0.5 * b, z: -0.32 },
      forearm_l: { x: -0.9 - 0.2 * b }
    }
  };
}

/**
 * 물주기: 오른손에 든 물뿌리개를 앞으로 내밀어 기울이고, 상체를 살짝 숙여 나무 밑동을 본다.
 * 6초 주기로 물줄기를 좌우로 천천히 옮기며(오른팔이 살짝 쓸린다) 왼손은 허리에 둔다.
 */
export function waterPose(t: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  const sweep = m * wave(t, 6);
  return {
    bones: {
      spine: { x: 0.18 },
      head: { x: 0.28, y: 0.1 * sweep },
      arm_r: { x: -0.85, z: 0.05 + 0.18 * sweep },
      forearm_r: { x: -0.25 },
      arm_l: { x: 0.15, z: 0.45 },
      forearm_l: { x: -1.2, z: -0.3 }
    }
  };
}

/** 조깅 팔 흔들기 주기(초): Walk 클립을 1.55배로 돌릴 때 한 주기(두 걸음)에 맞춘다. */
export const JOG_SWING_PERIOD = 0.52;

/** 조깅: 상체를 살짝 앞으로 기울이고, 팔꿈치를 굽혀 걷기보다 크게 앞뒤로 흔든다(왼팔·오른팔이 엇갈린다). */
export function jogPose(t: number, reduceMotion = false): NpcPose {
  const swing = (reduceMotion ? 0 : 1) * wave(t, JOG_SWING_PERIOD);
  return {
    bones: {
      spine: { x: 0.2 },
      head: { x: -0.12 },
      arm_l: { x: 0.55 * swing, z: -0.06 },
      arm_r: { x: -0.55 * swing, z: 0.06 },
      forearm_l: { x: -1.15 },
      forearm_r: { x: -1.15 }
    }
  };
}

/**
 * 조깅 뒤 숨 고르기·스트레칭(t는 숨 고르기를 시작하고 지난 초): 처음 3초는 무릎에 손을 짚고 숨을 몰아쉬고,
 * 그 뒤로는 두 팔을 머리 위로 뻗어 좌우로 옆구리를 늘인다.
 */
export function jogBreathePose(t: number, reduceMotion = false): NpcPose {
  const m = reduceMotion ? 0 : 1;
  const stretch = reduceMotion ? 0 : smooth((t - 2.6) / 0.8);
  const pant = m * wave(t, 0.7);
  const side = m * wave(t, 3.2);
  const knees = 1 - stretch;
  return {
    hipsDrop: 0.05 * knees,
    bones: {
      spine: { x: (0.55 + 0.05 * pant) * knees - 0.05 * stretch, z: 0.22 * side * stretch },
      head: { x: -0.35 * knees - 0.1 * stretch },
      arm_l: { x: -0.65 * knees - 2.7 * stretch, z: -0.2 * knees - 0.25 * stretch },
      arm_r: { x: -0.65 * knees - 2.7 * stretch, z: 0.2 * knees + 0.25 * stretch },
      forearm_l: { x: -0.2 * knees - 0.2 * stretch },
      forearm_r: { x: -0.2 * knees - 0.2 * stretch },
      leg_l: { x: -0.35 * knees },
      leg_r: { x: -0.35 * knees },
      shin_l: { x: 0.6 * knees },
      shin_r: { x: 0.6 * knees }
    }
  };
}

/** 감정 절차 자세 종류(평소는 null/"neutral"). */
export type MoodPoseKind = "happy" | "reserved" | "distant";

/**
 * 10명 공통 18본 항등축 리그 위에 얹는 감정 절차 자세(t는 경과 초).
 * - happy: 미세한 밝은 리듬(1.8초 주기)으로 상체·고개를 살짝 든다.
 * - reserved(-1): 어깨·고개를 살짝 숙이고 느린 호흡(4.6초 주기)으로 가라앉는다.
 * - distant(-2): 상체를 살짝 비스듬히 틀고 고개를 숙이며 두 팔을 모으는 경계 자세를 취한다.
 * 동작 줄이기(reduceMotion)면 흔들림·호흡 없이 정적인 자세만 유지한다.
 * 우산·앉기·낚시·물주기·Talk 등 다른 포즈/동작과의 팔 충돌 회피는 적용부(lobby3d-npc)가 사용 중인 팔 본을 제외해 처리한다.
 */
export function moodPose(mood: MoodPoseKind | "neutral" | null, t: number, reduceMotion = false): NpcPose {
  if (!mood || mood === "neutral") return { bones: {} };
  const m = reduceMotion ? 0 : 1;
  switch (mood) {
    case "happy": {
      const bounce = m * wave(t, 1.8);
      const sway = m * wave(t, 3.6);
      return {
        bones: {
          spine: { x: -0.04 - 0.02 * bounce, z: 0.025 * sway },
          head: { x: -0.07 - 0.025 * bounce, z: 0.03 * sway }
        }
      };
    }
    case "reserved": {
      const breath = m * wave(t, 4.6);
      return {
        bones: {
          spine: { x: 0.09 + 0.02 * breath },
          head: { x: 0.12 + 0.015 * breath },
          arm_l: { x: 0.06, z: -0.05 },
          arm_r: { x: 0.06, z: 0.05 }
        }
      };
    }
    case "distant": {
      const breath = m * wave(t, 5.2);
      return {
        bones: {
          spine: { x: 0.1 + 0.012 * breath, y: -0.14 },
          head: { x: 0.08 + 0.01 * breath },
          arm_l: { x: -0.24, z: -0.12 },
          forearm_l: { x: -0.52, y: 0.2 },
          arm_r: { x: -0.2, z: 0.12 },
          forearm_r: { x: -0.46, y: -0.2 }
        }
      };
    }
  }
}
