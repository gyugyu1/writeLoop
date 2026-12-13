// 마을 야외 소품(상점·소지품·배치)의 서버 응답. 백엔드 VillageOutdoorDto를 따른다.

export interface VillageOutdoorProduct {
  propId: string;
  labelKo: string;
  category: string;
  price: number;
  maxOwned: number;
}

export interface VillageOutdoorPlacedProp {
  id: string;
  propId: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface VillageOutdoorServerState {
  balance: number;
  catalog: VillageOutdoorProduct[];
  /** 가진 총 개수(놓은 것 포함). */
  ownedCounts: Record<string, number>;
  /** 소지품에 남은 개수(가진 것 - 놓은 것). */
  pocketCounts: Record<string, number>;
  placed: VillageOutdoorPlacedProp[];
  maxPlaced: number;
}
