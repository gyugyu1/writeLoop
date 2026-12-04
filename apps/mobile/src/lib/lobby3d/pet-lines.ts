import type { ActionType } from "./engine";
import { lobbyGreeting, type LearningStatus } from "./lobby-greeting";
import type { PetSpeech } from "./pet";

// 라룹이 펫을 눌렀을 때 하는 말. 로비 인사와 같은 학습 상태(LearningStatus)로 어떤 상태인지 고르고(lobbyGreeting),
// 누를 때마다 상태 말과 영어 한마디 팁을 번갈아 한다. 새 LLM 호출이나 서버 요청은 없다.

export interface PetLine extends PetSpeech {
  /** 말하며 하는 동작. "동작 줄이기"면 펫이 큰 동작을 손 흔들기로 바꾼다. */
  action: ActionType;
}

/** 쓰기를 시작하는 버튼(질문 고르기 판을 연다). */
const WRITE_BUTTON = { label: "쓰러 가기", kind: "question" } as const;
/** 쓰다 만 답을 잇는 버튼. */
const RESUME_BUTTON = { label: "이어 쓰기", kind: "resume" } as const;
/** 오늘 이미 썼을 때 한 번 더 쓰는 버튼. */
const MORE_BUTTON = { label: "더 써 보기", kind: "question" } as const;

/** 영어 한마디 팁. 상태 말 사이사이에 차례로 한다. */
export const PET_TIPS: readonly string[] = [
  "영어 한마디! 'I think ~'로 시작하면 내 생각을 쉽게 말할 수 있어.",
  "영어 한마디! 'because'로 이유를 하나 붙이면 글이 더 또렷해져.",
  "영어 한마디! 어제 일은 과거형으로. go → went, eat → ate.",
  "영어 한마디! 'For example,'으로 예를 들어 봐.",
  "영어 한마디! 'very good' 대신 'great'처럼 한 단어로 말해 봐.",
  "영어 한마디! 'I like it, too.'의 too는 '나도'라는 뜻이야."
];

/** 학습 상태에 맞는 말(로비 인사의 상태 고르기를 그대로 쓴다). 상태를 모르면(로그인 전·정보 없음) 쓰기를 권한다. */
export function petStatusLine(status: LearningStatus | null): PetLine {
  if (status?.hasIncomplete) return { line: "쓰다 만 답이 있어. 마저 써 볼까?", button: RESUME_BUTTON, action: "point" };
  const kind = status ? lobbyGreeting(status).kind : "default";
  if (!status || kind === "default" || kind === "longTime") {
    if (status?.ready && status.streakDays > 0 && !status.completedToday) {
      return { line: `${status.streakDays}일 연속 기록을 이어 가자! 오늘 한 문장 써 볼까?`, button: WRITE_BUTTON, action: "point" };
    }
    return { line: "오늘은 아직 안 썼지? 나랑 한 문장만 써 보자!", button: WRITE_BUTTON, action: "point" };
  }
  if (kind === "first") return { line: "안녕, 나는 라룹이야! 첫 영어 문장을 같이 써 볼까?", button: WRITE_BUTTON, action: "wave" };
  if (kind === "done") {
    const line = status.streakDays >= 2 ? `${status.streakDays}일 연속이야! 오늘도 해냈네, 최고야!` : "오늘 쓰기 끝! 정말 잘했어.";
    return { line, button: MORE_BUTTON, action: "hop" };
  }
  // 연속 기록 중인데 오늘은 아직(kind === "streak")
  return { line: `${status.streakDays}일째 이어 쓰는 중! 오늘도 써서 기록을 이어 가자.`, button: WRITE_BUTTON, action: "point" };
}

/**
 * tapCount번째(0부터) 눌렀을 때 할 말. 짝수 번째는 상태 말, 홀수 번째는 영어 팁(차례로 돈다).
 * 팁에도 상태 말과 같은 버튼을 붙여, 어느 말풍선에서든 쓰기 화면으로 갈 수 있게 한다.
 */
export function petLine(status: LearningStatus | null, tapCount: number): PetLine {
  const base = petStatusLine(status);
  if (tapCount % 2 === 0) return base;
  const tip = PET_TIPS[Math.floor(tapCount / 2) % PET_TIPS.length];
  return { line: tip, button: base.button, action: "wave" };
}
