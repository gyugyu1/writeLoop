// 모바일 앱 API 타입. 도메인별 모듈(./types/*)로 나뉘어 있고, 기존 `@/lib/types` import가 그대로 되도록 여기서 모두 다시 내보낸다.
export * from "./types/common";
export * from "./types/auth";
export * from "./types/expression";
export * from "./types/feedback";
export * from "./types/practice";
export * from "./types/diary";
export * from "./types/now";
export * from "./types/lobby";
export * from "./types/village";
export * from "./types/suggestion";
export * from "./types/admin";
export * from "./types/house-upgrade";
export * from "./types/village-outdoor";
export * from "./types/furniture-interactions";

/** 이웃 대사에서 탭한 단어의 문맥 풀이 요청(POST /api/npc-missions/word-lookup) */
export type NpcWordLookupRequest = {
  word: string;
  sentenceEn: string;
  sentenceKo?: string | null;
};

export type NpcWordLookupResponse = {
  /** 문맥상 숙어면 그 표현 전체, 아니면 표제어 */
  expression: string;
  partOfSpeechKo: string;
  meaningKo: string;
  exampleEn: string;
  exampleKo: string;
};
