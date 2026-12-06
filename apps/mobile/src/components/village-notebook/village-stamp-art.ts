import type { ImageSourcePropType } from "react-native";

/**
 * 이웃 10명의 우표 일러스트(512×640, 4:5). 상단 65%에 얼굴과 소품이 있고 하단 25%는 이름표를 얹도록 비워 그렸다.
 * 정적 require만 쓴다(Metro가 번들에 넣는다).
 */
export type VillageStampArt = {
  /** 우표 번호 라벨 */
  number: string;
  /** 우표 일러스트. 아직 그림이 없는 이웃(브루노 등)은 없어서 우표 틀·색·번호만 보인다 */
  image?: ImageSourcePropType;
  /** 캐릭터 시그니처 컬러(테두리·우편 소인·잠금 표시) */
  color: string;
};

export const VILLAGE_STAMP_ART: Record<string, VillageStampArt> = {
  oliver: { number: "NO.01", image: require("../../../assets/images/stamps/stamp-oliver.png"), color: "#4F94C8" },
  hazel: { number: "NO.02", image: require("../../../assets/images/stamps/stamp-hazel.png"), color: "#6E9F78" },
  arthur: { number: "NO.03", image: require("../../../assets/images/stamps/stamp-arthur.png"), color: "#B98A45" },
  chloe: { number: "NO.04", image: require("../../../assets/images/stamps/stamp-chloe.png"), color: "#D9786F" },
  leo: { number: "NO.05", image: require("../../../assets/images/stamps/stamp-leo.png"), color: "#3E9C91" },
  celine: { number: "NO.06", image: require("../../../assets/images/stamps/stamp-celine.png"), color: "#8E7BBE" },
  milo: { number: "NO.07", image: require("../../../assets/images/stamps/stamp-milo.png"), color: "#A84324" },
  luna: { number: "NO.08", image: require("../../../assets/images/stamps/stamp-luna.png"), color: "#3B4C8A" },
  kyle: { number: "NO.09", image: require("../../../assets/images/stamps/stamp-kyle.png"), color: "#1F6B5C" },
  // stamp-bruno.png는 그래픽 워커가 제작 중이다. 파일이 저장소에 들어오면 image에 require를 더한다
  bruno: { number: "NO.10", color: "#8A4F1D" }
};

/** 모르는 이웃이면 undefined. 그림 없이 기본 모양으로 보인다 */
export const villageStampArt = (senderId: string): VillageStampArt | undefined => VILLAGE_STAMP_ART[senderId];

/** '2026-12-04' → '2026.12.04'. 한 줄에 떨어지는 짧은 우표 날짜. 모양이 다르면 받은 글 그대로 */
export function stampDateLabel(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return match ? `${match[1]}.${match[2]}.${match[3]}` : date;
}
