import type { PromptDifficulty } from "../../api/types";

export const DIFFICULTIES: PromptDifficulty[] = ["I", "A", "B", "C"];
export const DIFFICULTY_LABELS: Record<string, string> = { I: "입문", A: "쉬움", B: "보통", C: "어려움" };

export const HINT_TYPES = ["STARTER", "VOCAB_WORD", "VOCAB_PHRASE", "STRUCTURE", "DETAIL", "LINKER"];

export const SLOT_LABELS: Record<string, string> = {
  FEATURED: "대표 추천",
  ALTERNATIVE_1: "대안 1",
  ALTERNATIVE_2: "대안 2"
};

export const REASON_LABELS: Record<string, string> = {
  QUICK_START: "첫 문장 시작 쉬움",
  REUSE_SAVED_EXPRESSION: "저장 표현 재사용",
  ONE_REASON_UP: "이유 한 줄 확장",
  TIME_MARKER_REUSE: "시간·장소 표현 재사용",
  TOPIC_FRESH: "새로운 주제 감각",
  STREAK_KEEPER: "연속 학습 유지",
  HALF_STEP_GROWTH: "반 걸음 성장",
  ADD_EXAMPLE: "예시 붙이기",
  CATEGORY_BALANCE: "카테고리 균형",
  LOW_PRESSURE_VALID: "가볍게 시작 가능",
  SAVEABLE_OUTPUT: "표현 저장 기대",
  TRANSFER_PRACTICE: "익숙한 표현 전이"
};
