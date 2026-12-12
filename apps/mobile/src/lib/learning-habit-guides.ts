export type LearningTag =
  | "ARTICLE"
  | "VERB_TENSE"
  | "VERB_FORM"
  | "SUBJECT_VERB_AGREEMENT"
  | "NOUN_NUMBER"
  | "PREPOSITION"
  | "WORD_ORDER"
  | "SENTENCE_CORE"
  | "CLAUSE_LINK"
  | "WORD_CHOICE"
  | "COLLOCATION"
  | "IDIOMATIC_PHRASING"
  | "REASON_SUPPORT"
  | "SPECIFIC_DETAIL"
  | "TASK_REQUIREMENT";

interface HabitExample {
  wrong: string;
  right: string;
  note: string;
}

interface HabitGuide {
  title: string;
  summary: string;
  rules: readonly [string, string, string?];
  examples: readonly [HabitExample, HabitExample];
  quickTip: string;
}

const guides: Record<LearningTag, HabitGuide> = {
  ARTICLE: {
    title: "a·an·the 골라 쓰기 (관사)",
    summary: "관사는 읽는 사람이 어느 대상을 말하는지 알 수 있게 도와줘요.",
    rules: [
      "여럿 중 하나를 처음 소개할 때는 셀 수 있는 단수 명사 앞에 a나 an을 써요.",
      "a와 an은 바로 다음 말의 첫소리로 골라요. 모음 소리면 an을 써요.",
      "앞에서 말했거나 서로 어느 것인지 아는 대상에는 the를 써요."
    ],
    examples: [
      { wrong: "She waited for a hour.", right: "She waited for an hour.", note: "hour는 h를 발음하지 않아 모음 소리로 시작해요." },
      { wrong: "I bought a lamp. A lamp is blue.", right: "I bought a lamp. The lamp is blue.", note: "방금 소개한 바로 그 램프를 다시 말해요." }
    ],
    quickTip: "하나를 가리키는 명사 앞에서 읽는 사람도 어느 것인지 아는지 확인해요."
  },
  VERB_TENSE: {
    title: "언제 일어난 일인지 보여 주기 (시제)",
    summary: "동사의 시제로 일이 언제 일어났는지 알려 줘요.",
    rules: [
      "어제처럼 이미 끝난 때의 일은 과거형으로 써요.",
      "매일 반복하는 습관은 현재형으로 써요.",
      "같은 시간대의 일을 이어 쓸 때는 시제가 갑자기 바뀌지 않는지 봐요."
    ],
    examples: [
      { wrong: "I walk home yesterday.", right: "I walked home yesterday.", note: "yesterday가 가리키는 일은 이미 끝났어요." },
      { wrong: "I usually drank tea in the morning.", right: "I usually drink tea in the morning.", note: "지금도 아침마다 하는 습관이라면 현재형을 써요." }
    ],
    quickTip: "시간을 나타내는 말과 동사의 시제가 맞는지 훑어봐요."
  },
  VERB_FORM: {
    title: "앞말에 맞게 동사 모양 고르기 (동사 형태)",
    summary: "동사 앞에 어떤 말이 오는지 보면 알맞은 모양을 고를 수 있어요.",
    rules: [
      "can이나 should 뒤에는 동사원형을 써요.",
      "하고 싶은 일을 말할 때는 want to 뒤에 동사원형을 써요.",
      "즐기는 활동은 enjoy 뒤에 동사에 -ing를 붙여 말해요."
    ],
    examples: [
      { wrong: "I can swims.", right: "I can swim.", note: "can 뒤에는 swim처럼 기본 모양을 써요." },
      { wrong: "I enjoy to cook.", right: "I enjoy cooking.", note: "enjoy 뒤에 활동을 말할 때는 cooking처럼 써요." }
    ],
    quickTip: "동사 바로 앞에 can, want to, enjoy 같은 말이 있는지 봐요."
  },
  SUBJECT_VERB_AGREEMENT: {
    title: "주어에 맞게 동사 쓰기 (주어·동사 일치)",
    summary: "누가 하는 일인지에 따라 현재형 동사의 모양이 달라져요.",
    rules: [
      "현재형에서 he, she, it이나 한 사람·한 가지가 주어면 일반동사에 보통 -s를 붙여요.",
      "I, you, we, they 뒤의 일반동사는 현재형에서 기본 모양을 써요.",
      "be동사는 현재형에서 I에는 am, he·she·it에는 is, you·we·they에는 are를 써요."
    ],
    examples: [
      { wrong: "My sister work nearby.", right: "My sister works nearby.", note: "My sister는 she로 바꿀 수 있어요." },
      { wrong: "The books is on the desk.", right: "The books are on the desk.", note: "주어가 여러 권의 책이라 are를 써요." }
    ],
    quickTip: "주어를 he, she, it, they 같은 말로 바꿔 읽으며 동사를 확인해요."
  },
  NOUN_NUMBER: {
    title: "하나인지 여럿인지 나타내기 (명사의 단수·복수)",
    summary: "셀 수 있는 명사는 하나일 때와 여럿일 때 모양이 달라져요.",
    rules: [
      "two, three, many 뒤의 셀 수 있는 명사는 복수형을 써요.",
      "대부분 -s나 -es를 붙이지만 child → children처럼 모양이 달라지는 말도 있어요.",
      "정보를 뜻하는 information처럼 그대로 셀 수 없는 말은 a piece of 같은 단위를 써요."
    ],
    examples: [
      { wrong: "I have two notebook.", right: "I have two notebooks.", note: "두 권이라 notebooks라고 써요." },
      { wrong: "She gave me an information.", right: "She gave me a piece of information.", note: "정보 하나는 a piece of information이라고 써요." }
    ],
    quickTip: "숫자나 many 바로 뒤의 명사가 복수형인지 봐요."
  },
  PREPOSITION: {
    title: "시간·장소에 맞는 짧은 말 쓰기 (전치사)",
    summary: "at, on, in 같은 전치사로 시간과 장소를 더 정확히 알려 줘요.",
    rules: [
      "시각 앞에는 at, 요일이나 날짜 앞에는 on, 월이나 연도 앞에는 in을 써요.",
      "장소를 만나는 지점으로 보면 at, 표면 위면 on, 안쪽이면 in을 써요."
    ],
    examples: [
      { wrong: "Let's meet in Friday.", right: "Let's meet on Friday.", note: "금요일은 요일이라 on을 써요." },
      { wrong: "The keys are at my bag.", right: "The keys are in my bag.", note: "열쇠가 가방 안에 있다고 말할 때는 in을 써요." }
    ],
    quickTip: "시간이면 시각·요일·월 중 어디에 해당하는지, 장소면 안인지 위인지 떠올려요."
  },
  WORD_ORDER: {
    title: "말을 자연스러운 순서로 놓기 (어순)",
    summary: "영어 문장에서는 누가 무엇을 하는지 순서로 보여 줘요.",
    rules: [
      "평서문에서는 보통 주어, 동사, 목적어 순서로 써요.",
      "often이나 usually는 보통 일반동사 앞에, be동사 뒤에 놓아요."
    ],
    examples: [
      { wrong: "I my bag packed.", right: "I packed my bag.", note: "packed를 주어 I 바로 뒤에 써요." },
      { wrong: "She usually is early.", right: "She is usually early.", note: "평소 습관을 편하게 말할 때는 usually를 is 뒤에 놓아요." }
    ],
    quickTip: "문장 앞에서 ‘누가 → 무엇을 해요’ 순서로 읽히는지 확인해요."
  },
  SENTENCE_CORE: {
    title: "한 문장에 뼈대 세우기 (주어와 동사)",
    summary: "주어와 동사를 챙기면 누가 어떤 상태인지, 무엇을 하는지 전할 수 있어요.",
    rules: [
      "평서문에는 보통 주어와 동사를 모두 써요.",
      "주어의 상태를 형용사로 말할 때는 be동사를 챙겨요.",
      "Because로 이유를 시작했다면 그 이유로 어떤 일이 일어났는지 이어 써요."
    ],
    examples: [
      { wrong: "My room quiet.", right: "My room is quiet.", note: "방의 상태를 말하려면 is가 필요해요." },
      { wrong: "Went to the library after lunch.", right: "I went to the library after lunch.", note: "누가 도서관에 갔는지 I로 밝혀요." }
    ],
    quickTip: "문장마다 주어와 동사에 각각 손가락을 짚어 봐요."
  },
  CLAUSE_LINK: {
    title: "두 생각을 이어 주기 (접속사)",
    summary: "접속사를 쓰면 두 생각이 이유, 결과, 대비 중 어떻게 이어지는지 보여 줄 수 있어요.",
    rules: [
      "because 뒤에는 이유를, so 뒤에는 결과를 써요.",
      "서로 다른 점을 보여 주려면 but을 써요.",
      "완성된 문장 두 개를 잇는 데 쉼표만 썼다면 접속사를 넣거나 마침표로 나눠요."
    ],
    examples: [
      { wrong: "Because I was tired, so I went to bed early.", right: "I was tired, so I went to bed early.", note: "so로 결과를 이을 때는 이유 앞에 because를 함께 쓰지 않아요." },
      { wrong: "I wanted to go out, it was raining.", right: "I wanted to go out, but it was raining.", note: "하고 싶었던 일과 날씨를 but으로 이어요." }
    ],
    quickTip: "이어 붙인 두 생각 사이가 이유인지, 결과인지, 대비인지 확인해요."
  },
  WORD_CHOICE: {
    title: "뜻에 맞는 단어 고르기 (단어 선택)",
    summary: "비슷해 보이는 단어도 상황과 말하는 사람에 따라 뜻이 달라져요.",
    rules: [
      "직접 하는 일인지 다른 사람이 해 주는 일인지 확인해요.",
      "내가 느낀 감정과 그 감정을 일으킨 대상을 구분해요."
    ],
    examples: [
      { wrong: "Can you borrow me your pen?", right: "Can you lend me your pen?", note: "펜을 주는 사람은 lend, 받아 쓰는 사람은 borrow를 써요." },
      { wrong: "I was boring during the movie.", right: "I was bored during the movie.", note: "내가 지루함을 느꼈다면 bored를 써요." }
    ],
    quickTip: "헷갈리는 단어를 하나 골라 누가 무엇을 하는지 다시 읽어 봐요."
  },
  COLLOCATION: {
    title: "함께 쓰는 단어 묶기 (어울리는 표현)",
    summary: "자주 같이 쓰이는 단어를 한 묶음으로 익히면 표현이 자연스러워져요.",
    rules: [
      "결정이나 계획을 말할 때는 make a decision, make a plan으로 묶어 익혀요.",
      "명사를 꾸미는 말도 함께 익혀요. 비가 많이 올 때는 heavy rain이라고 해요."
    ],
    examples: [
      { wrong: "We did a decision.", right: "We made a decision.", note: "결정을 내린다는 말은 make a decision으로 써요." },
      { wrong: "There was strong rain last night.", right: "There was heavy rain last night.", note: "비의 양이 많았다는 뜻에는 heavy rain이 자연스러워요." }
    ],
    quickTip: "자주 쓰는 명사 하나를 골라 앞의 동사나 형용사가 익숙한 짝인지 봐요."
  },
  IDIOMATIC_PHRASING: {
    title: "상황에 맞는 말로 바꿔 쓰기 (자연스러운 표현)",
    summary: "한국어 표현을 단어마다 옮기기보다 같은 상황에서 쓰는 영어 표현을 골라요.",
    rules: [
      "약속이나 모임에 늦을 것 같으면 I’m running late라고 말해요.",
      "이해가 됐다는 반응은 I get it, 말이 된다는 반응은 That makes sense로 전해요."
    ],
    examples: [
      { wrong: "I will go a little late to our meeting.", right: "I'm running a little late for our meeting.", note: "약속 시간보다 조금 늦을 것 같을 때 쓰는 표현이에요." },
      { wrong: "Oh, I understand the meaning now.", right: "Oh, I get it now.", note: "친구의 설명을 듣고 이해했다는 짧은 반응이에요." }
    ],
    quickTip: "이 문장을 같은 상황에서 친구에게도 이렇게 말할지 떠올려요."
  },
  REASON_SUPPORT: {
    title: "의견 뒤에 이유 붙이기 (근거)",
    summary: "의견에 그렇게 생각한 이유를 붙이면 읽는 사람이 내 선택을 이해할 수 있어요.",
    rules: [
      "내 의견 뒤에 ‘왜?’라고 물어보고 이유를 하나 답해요.",
      "이유가 막연하면 내 경험이나 의견을 뒷받침하는 일을 한 가지 덧붙여요."
    ],
    examples: [
      { wrong: "I prefer studying at home because it's better.", right: "I prefer studying at home because I can take breaks whenever I need to.", note: "집에서 공부할 때 어떤 점이 좋은지 설명해요." },
      { wrong: "Our park needs more benches.", right: "Our park needs more benches because there are few places to rest after a walk.", note: "벤치가 왜 필요한지 공원을 쓰는 상황으로 보여 줘요." }
    ],
    quickTip: "내 주장만 읽고도 ‘왜?’에 답할 수 있는지 확인해요."
  },
  SPECIFIC_DETAIL: {
    title: "장면이 떠오르게 쓰기 (구체적인 묘사)",
    summary: "시간, 장소, 행동 같은 단서를 하나 넣으면 읽는 사람이 장면을 떠올리기 쉬워요.",
    rules: [
      "something이나 somewhere를 썼다면 무엇인지, 어디인지 하나를 밝혀요.",
      "좋았다고 썼다면 기억에 남은 행동이나 장면을 하나 넣어요."
    ],
    examples: [
      { wrong: "I ate something nice.", right: "I ate warm apple pie at the market.", note: "먹은 것과 장소를 알려 줘요." },
      { wrong: "It was a fun afternoon.", right: "We spent the afternoon flying kites by the river.", note: "무엇을 하며 즐거웠는지 장면이 보여요." }
    ],
    quickTip: "다 읽고 나서 눈앞에 떠오르는 장면이 하나 있는지 봐요."
  },
  TASK_REQUIREMENT: {
    title: "질문에서 요청한 내용 챙기기 (과제 조건)",
    summary: "질문이 요청한 내용을 모두 답하면 글의 방향이 또렷해져요.",
    rules: [
      "무엇을, 언제, 왜처럼 질문이 요구하는 답에 표시해요.",
      "두 가지를 말하거나 비교하라는 요청이 있으면 글에 각각 들어 있는지 봐요."
    ],
    examples: [
      { wrong: "I exercise at the gym.", right: "I exercise at the gym on Saturdays.", note: "어디서, 언제 운동하는지 묻는 질문에 둘 다 답해요." },
      { wrong: "I like taking the train.", right: "I prefer the train to the bus because the train is faster.", note: "기차와 버스 중 하나를 고르고 이유를 말하라는 조건을 채워요." }
    ],
    quickTip: "제출 전에 질문을 한 번 더 읽고 요청마다 답이 있는지 짚어 봐요."
  }
};

const fallbackGuide = {
  title: "글 한 번 더 살펴보기",
  summary: "문장을 한 줄씩 읽으면서 전하고 싶은 뜻이 잘 드러나는지 살펴봐요.",
  rules: ["질문에서 부탁한 내용에 답했는지 확인해요.", "뜻이 흐릿한 문장에 시간이나 행동을 하나 덧붙여요."],
  examples: [],
  quickTip: "글에서 가장 전하고 싶은 문장을 한 번 더 읽어 봐요."
};

export function getLearningHabitGuide(tag: string) {
  return Object.prototype.hasOwnProperty.call(guides, tag) ? guides[tag as LearningTag] : fallbackGuide;
}
