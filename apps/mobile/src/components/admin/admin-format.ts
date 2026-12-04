import type { DailyDifficulty, PromptDifficulty } from "@/lib/types";

export function formatDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getRangeStartDate(days: number) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - (days - 1));
  return formatDateInputValue(date);
}

export function getRangeEndDate() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return formatDateInputValue(date);
}

export function getDifficultyLabel(difficulty: PromptDifficulty | DailyDifficulty) {
  switch (difficulty) {
    case "I":
      return "입문";
    case "A":
      return "쉬움";
    case "B":
      return "보통";
    case "C":
      return "도전";
    default:
      return difficulty;
  }
}

export function getRecommendationSlotLabel(slotType: string) {
  switch (slotType) {
    case "FEATURED":
      return "대표 추천";
    case "ALTERNATIVE_1":
      return "대안 1";
    case "ALTERNATIVE_2":
      return "대안 2";
    default:
      return slotType;
  }
}

export function getRecommendationReasonLabel(reasonCode: string) {
  switch (reasonCode) {
    case "QUICK_START":
      return "첫 문장 시작이 쉬워요";
    case "REUSE_SAVED_EXPRESSION":
      return "저장 표현을 다시 써볼 수 있어요";
    case "ONE_REASON_UP":
      return "이유를 한 단계 더 확장해요";
    case "TIME_MARKER_REUSE":
      return "시간 표현을 붙이기 좋아요";
    case "TOPIC_FRESH":
      return "최근에 덜 푼 주제예요";
    case "STREAK_KEEPER":
      return "부담 없이 연속 학습을 이어가요";
    case "HALF_STEP_GROWTH":
      return "반 걸음 성장용 질문이에요";
    case "ADD_EXAMPLE":
      return "예시를 붙이기 쉬워요";
    case "CATEGORY_BALANCE":
      return "주제 균형을 맞춰줘요";
    case "LOW_PRESSURE_VALID":
      return "가볍지만 답안은 충분히 만들 수 있어요";
    case "SAVEABLE_OUTPUT":
      return "저장할 표현이 나오기 쉬워요";
    case "TRANSFER_PRACTICE":
      return "다른 질문에도 옮겨 쓰기 좋아요";
    default:
      return reasonCode;
  }
}

export function formatMetricRate(value: number) {
  return `${Math.round((value || 0) * 1000) / 10}%`;
}

export function formatMetricCount(value: number) {
  return (value || 0).toLocaleString("ko-KR");
}
