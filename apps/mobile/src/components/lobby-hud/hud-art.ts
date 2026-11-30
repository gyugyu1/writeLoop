import type { ImageSourcePropType } from "react-native";

// 로비 나무 버튼 그림. Codex가 만든 C:\WriteLoop-asset\로비-나무버튼\output\app\hud-*.png(2배 PNG)를 assets/images/lobby-hud/ 로 복사했다.
// 그림을 바꿀 때는 파일만 바꿔 끼우면 된다(크기·축이 같으면). 값을 null로 두면 같은 크기·같은 축의 View로 만든 임시 모양을 그린다.
// 파일 이름에 @2x가 없어 Metro는 1배 크기로 읽으므로, 부품은 늘 너비·높이를 pt로 정해 그린다(들보도 조각을 늘어놓는다).
// 글자·아이콘은 늘 앱이 위에 그린다.

export interface LobbyHudArt {
  /** 걸린 팻말(116×124pt, 밧줄 꼭짓점 (58,3)). 판은 아래 116×74 */
  signWood: ImageSourcePropType | null;
  signOrange: ImageSourcePropType | null;
  signWoodPressed: ImageSourcePropType | null;
  signOrangePressed: ImageSourcePropType | null;
  /** 들보(높이 20pt, 가로로 이어 붙이는 120pt 조각)와 양 끝(12×20pt) */
  beamTile: ImageSourcePropType | null;
  beamCapLeft: ImageSourcePropType | null;
  beamCapRight: ImageSourcePropType | null;
  /** 못(14×18pt, 머리 가운데 (7,7)) */
  nail: ImageSourcePropType | null;
  /** 둥근 나무 버튼(50×55pt, 아래 5pt는 입술) */
  round: ImageSourcePropType | null;
  roundPressed: ImageSourcePropType | null;
  roundActive: ImageSourcePropType | null;
  /** 메뉴 안 아이콘 칸(32×32pt) */
  menuTile: ImageSourcePropType | null;
}

export const LOBBY_HUD_ART: LobbyHudArt = {
  signWood: require("../../../assets/images/lobby-hud/hud-sign-wood.png"),
  signOrange: require("../../../assets/images/lobby-hud/hud-sign-orange.png"),
  signWoodPressed: require("../../../assets/images/lobby-hud/hud-sign-wood-pressed.png"),
  signOrangePressed: require("../../../assets/images/lobby-hud/hud-sign-orange-pressed.png"),
  beamTile: require("../../../assets/images/lobby-hud/hud-beam-tile.png"),
  beamCapLeft: require("../../../assets/images/lobby-hud/hud-beam-cap-left.png"),
  beamCapRight: require("../../../assets/images/lobby-hud/hud-beam-cap-right.png"),
  nail: require("../../../assets/images/lobby-hud/hud-nail.png"),
  round: require("../../../assets/images/lobby-hud/hud-round.png"),
  roundPressed: require("../../../assets/images/lobby-hud/hud-round-pressed.png"),
  roundActive: require("../../../assets/images/lobby-hud/hud-round-active.png"),
  menuTile: require("../../../assets/images/lobby-hud/hud-menu-tile.png")
};

/** 나무 색(임시 모양과 그림 밖 테두리). 시안 v8의 값이다. */
export const WOOD = {
  line: "#3D1B0F",
  light: "#D69A5E",
  mid: "#BC7D45",
  dark: "#A8693A",
  lip: "#6A3A17",
  orange: "#E7781C",
  orangeDark: "#C95E06",
  orangeLip: "#8A3A00",
  rope: "#7A5230",
  ropeLight: "#C9A06E",
  metal: "#7A6250",
  glow: "#FFC23D",
  labelOnWood: "#FFF3DF",
  iconOnWood: "#3A1A08"
} as const;
