// 연속 칩 그림(손그림 불꽃, 라룹이 얼굴). 원본은 Codex가 만든 C:\WriteLoop-asset\연속칩-애니메이션\output-v2\app 이고,
// assets/images/streak/ 로 그대로 복사했다. 라룹이 프레임 시간은 그 폴더의 timing.json을 옮겨 적었다.
// Metro가 그림을 번들에 넣으려면 require가 글자 그대로여야 해서 목록을 손으로(스크립트로) 적는다.
import type { ImageSourcePropType } from "react-native";
import type { FlameLevel, StreakStage } from "@/lib/streak-hero";

export interface FlipFrame {
  source: ImageSourcePropType;
  ms: number;
}

/** 불꽃 한 장 시간(18fps). */
export const FLAME_FRAME_MS = 1000 / 18;

/** 불꽃 그림 크기(pt). 그림은 2배(520×140px)다. */
export const FLAME_SIZE = { width: 260, height: 70 } as const;

export const FLAME_FRAMES: Record<FlameLevel, readonly FlipFrame[]> = {
  small: [
    { source: require("../../../assets/images/streak/flame/small/flame-small-00.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-01.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-02.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-03.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-04.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-05.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-06.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-07.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-08.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-09.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-10.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-11.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-12.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-13.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-14.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-15.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-16.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/small/flame-small-17.png"), ms: FLAME_FRAME_MS }
  ],
  medium: [
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-00.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-01.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-02.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-03.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-04.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-05.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-06.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-07.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-08.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-09.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-10.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-11.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-12.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-13.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-14.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-15.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-16.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/medium/flame-medium-17.png"), ms: FLAME_FRAME_MS }
  ],
  large: [
    { source: require("../../../assets/images/streak/flame/large/flame-large-00.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-01.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-02.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-03.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-04.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-05.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-06.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-07.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-08.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-09.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-10.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-11.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-12.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-13.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-14.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-15.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-16.png"), ms: FLAME_FRAME_MS },
    { source: require("../../../assets/images/streak/flame/large/flame-large-17.png"), ms: FLAME_FRAME_MS }
  ]
};

export const LAROOP_FRAMES: Record<StreakStage, readonly FlipFrame[]> = {
  default: [
    { source: require("../../../assets/images/streak/laroop/default/laroop-default-00.png"), ms: 2760 },
    { source: require("../../../assets/images/streak/laroop/default/laroop-default-01.png"), ms: 80 },
    { source: require("../../../assets/images/streak/laroop/default/laroop-default-02.png"), ms: 80 },
    { source: require("../../../assets/images/streak/laroop/default/laroop-default-03.png"), ms: 80 }
  ],
  "03": [
    { source: require("../../../assets/images/streak/laroop/03/laroop-03-00.png"), ms: 2350 },
    { source: require("../../../assets/images/streak/laroop/03/laroop-03-01.png"), ms: 80 },
    { source: require("../../../assets/images/streak/laroop/03/laroop-03-02.png"), ms: 80 },
    { source: require("../../../assets/images/streak/laroop/03/laroop-03-03.png"), ms: 80 },
    { source: require("../../../assets/images/streak/laroop/03/laroop-03-04.png"), ms: 410 }
  ],
  "07": [
    { source: require("../../../assets/images/streak/laroop/07/laroop-07-00.png"), ms: 1340 },
    { source: require("../../../assets/images/streak/laroop/07/laroop-07-01.png"), ms: 90 },
    { source: require("../../../assets/images/streak/laroop/07/laroop-07-02.png"), ms: 350 },
    { source: require("../../../assets/images/streak/laroop/07/laroop-07-03.png"), ms: 90 },
    { source: require("../../../assets/images/streak/laroop/07/laroop-07-04.png"), ms: 140 },
    { source: require("../../../assets/images/streak/laroop/07/laroop-07-05.png"), ms: 990 }
  ],
  "14": [
    { source: require("../../../assets/images/streak/laroop/14/laroop-14-00.png"), ms: 1790 },
    { source: require("../../../assets/images/streak/laroop/14/laroop-14-01.png"), ms: 90 },
    { source: require("../../../assets/images/streak/laroop/14/laroop-14-02.png"), ms: 515 },
    { source: require("../../../assets/images/streak/laroop/14/laroop-14-03.png"), ms: 90 },
    { source: require("../../../assets/images/streak/laroop/14/laroop-14-04.png"), ms: 515 }
  ],
  "21": [
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-00.png"), ms: 360 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-01.png"), ms: 110 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-02.png"), ms: 110 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-03.png"), ms: 200 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-04.png"), ms: 360 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-05.png"), ms: 110 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-06.png"), ms: 110 },
    { source: require("../../../assets/images/streak/laroop/21/laroop-21-07.png"), ms: 640 }
  ],
  "30": [
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-00.png"), ms: 330 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-01.png"), ms: 115 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-02.png"), ms: 100 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-03.png"), ms: 125 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-04.png"), ms: 225 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-05.png"), ms: 115 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-06.png"), ms: 120 },
    { source: require("../../../assets/images/streak/laroop/30/laroop-30-07.png"), ms: 870 }
  ]
};

/** 오늘 아직 안 썼거나 연속이 0일일 때의 졸린 얼굴(한 장). */
export const LAROOP_SLEEPY: ImageSourcePropType = require("../../../assets/images/streak/laroop/default/laroop-default-sleepy.png");
