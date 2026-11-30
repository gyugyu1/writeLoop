import { WRITELOOP_SANS_LICENSE_TEXT, licenseParagraphs } from "./open-source-notices";

export type LegalDocumentId = "privacy-policy" | "privacy-consent" | "open-source-licenses";

type LegalDocumentSection = {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  /** 라이선스 원문처럼 길게 옮겨 놓은 글이면 작은 글자로 보인다 */
  fine?: boolean;
};

export type LegalDocument = {
  id: LegalDocumentId;
  title: string;
  subtitle: string;
  /** 시행일. 고지 문서(오픈소스 라이선스)는 없다 */
  effectiveDate?: string;
  sections: LegalDocumentSection[];
};

// 앱에 들어 있는 제3자 글꼴·모델·소리의 고지. 출처는 assets/fonts/OFL-WriteLoopSans.txt, assets/models/CREDITS.md, assets/audio/CREDITS.md에 적힌 것만 옮긴다
const OPEN_SOURCE_LICENSES: LegalDocument = {
  id: "open-source-licenses",
  title: "오픈소스 라이선스",
  subtitle: "라이트루프 앱에 들어 있는 다른 사람이 만든 글꼴, 3D 모델, 소리의 저작권과 라이선스입니다.",
  sections: [
    {
      title: "앱 글꼴: WriteLoop Sans",
      paragraphs: [
        "앱의 글자는 Pretendard 1.3.9(Copyright (c) 2021, Kil Hyung-jin, https://github.com/orioncactus/pretendard)를 고쳐 만든 WriteLoop Sans로 보입니다.",
        "앱에 쓰는 글자와 굵기 셋(Medium, Bold, ExtraBold)만 남기고, 예약된 글꼴 이름 Pretendard를 쓰지 않도록 이름을 바꿨습니다. 원본과 같은 SIL Open Font License 1.1을 따르며, 전문은 아래에 있습니다.",
        "Pretendard의 라틴 글자는 Inter(Rasmus Andersson), 한글은 Noto Sans CJK(Source Han Sans)에서 왔고, 둘 다 SIL Open Font License 1.1을 따릅니다."
      ]
    },
    {
      title: "3D 모델과 동작",
      bullets: [
        "방의 가구 일부: Kenney Furniture Kit 2.0(https://kenney.nl/assets/furniture-kit), CC0 1.0",
        "마을의 바위와 길: Kenney Fantasy Town Kit 2.0(https://kenney.nl/assets/fantasy-town-kit), CC0 1.0",
        "플레이어의 걷기·달리기 동작: Adobe Mixamo의 동작을 옮겨 다듬었고, Adobe Mixamo 이용 약관에 따라 씁니다.",
        "그 밖의 캐릭터, 건물, 가구, 마을 소품 모델은 라이트루프가 만들었습니다."
      ]
    },
    {
      title: "소리",
      bullets: [
        "발소리와 일부 효과음(문 닫기, 계단): Dan SFX의 Free Sound Pack 02 – Footsteps를 잘라 다듬어 씁니다.",
        "배경음악과 그 밖의 효과음은 라이트루프가 만들었습니다."
      ]
    },
    {
      title: "WriteLoop Sans 라이선스 원문(SIL Open Font License 1.1)",
      paragraphs: licenseParagraphs(WRITELOOP_SANS_LICENSE_TEXT),
      fine: true
    }
  ]
};

const LEGAL_DOCUMENTS: Record<LegalDocumentId, LegalDocument> = {
  "privacy-policy": {
    id: "privacy-policy",
    title: "개인정보처리방침",
    subtitle: "WriteLoop가 어떤 개인정보를 왜 처리하는지 안내합니다.",
    effectiveDate: "2026.10.23",
    sections: [
      {
        title: "0. 적용 대상 및 개발자 정보",
        paragraphs: [
          "본 개인정보처리방침은 Google Play와 App Store에 등록된 영어 작문 학습 앱 라이트루프(WriteLoop, 패키지명 kr.writeloop)에 적용됩니다.",
          "라이트루프(WriteLoop)는 개발자 박규원(Gyuwon Park)이 제공하고 운영합니다.",
          "문의 이메일: lwd33021@naver.com"
        ]
      },
      {
        title: "1. 처리하는 개인정보 항목",
        bullets: [
          "회원가입 및 로그인: 이메일 주소, 비밀번호(암호화 저장), 닉네임(표시 이름)",
          "소셜 로그인: 네이버, 구글, 카카오, Apple 계정 식별 정보와 제공된 이메일/이름 또는 닉네임",
          "서비스 이용 과정에서 생성되는 정보: 작성한 영어 문장, 다시쓰기 답변, 임시저장 초안, 영어일기(제목, 본문, 기분, 날짜), Now in English 문장, AI 피드백 결과, AI 코치 질문 및 응답, AI 회고, 학습 기록, 이용 로그, 접속 일시, 기기/앱 정보, 앱·서버 오류 기록(오류 내용, 기기 모델, 운영체제·앱 버전)"
        ]
      },
      {
        title: "2. 개인정보의 처리 목적",
        bullets: [
          "회원 식별, 회원가입, 로그인 및 계정 관리",
          "이메일 인증, 비밀번호 재설정, 보안 및 부정 이용 방지",
          "영어 작문·영어일기 피드백, AI 코치, Now in English 회고 기능 제공",
          "학습 기록 저장, 다시쓰기 기능 제공, 서비스 개선 및 문의 대응",
          "앱과 서버에서 발생한 오류 파악 및 수정"
        ]
      },
      {
        title: "3. 개인정보의 처리 및 보유 기간",
        bullets: [
          "회원정보와 학습기록은 회원 탈퇴 시까지 보관합니다.",
          "이메일 인증 및 비밀번호 재설정 정보는 목적 달성 후 지체 없이 삭제합니다.",
          "관련 법령에 따라 보관이 필요한 경우에는 해당 법령에서 정한 기간 동안 보관한 뒤 파기합니다."
        ]
      },
      {
        title: "4. 개인정보의 제3자 제공",
        paragraphs: [
          "WriteLoop는 원칙적으로 이용자의 개인정보를 외부에 제공하지 않습니다.",
          "다만, 이용자가 사전에 동의했거나 법령에 특별한 규정이 있는 경우에는 예외가 될 수 있습니다."
        ]
      },
      {
        title: "5. 개인정보 처리의 위탁 및 국외 이전",
        paragraphs: [
          "AI 피드백, AI 코치, 영어일기 피드백, Now in English 회고 기능 제공을 위해 외부 AI 서비스 사업자를 이용합니다."
        ],
        bullets: [
          "이전받는 자: OpenAI, L.L.C. (OpenAI API)",
          "이전 국가: 미국",
          "이전 항목: 사용자가 입력한 영어 문장, 다시쓰기 답변, AI 코치 질문, 영어일기(제목, 본문, 기분, 날짜, 직전에 쓴 같은 일기), Now in English 문장과 작성 시각, 피드백 생성에 필요한 최소 문맥 정보(질문 내용 등)",
          "이전 목적: AI 피드백, AI 코치 응답, 영어일기 피드백, Now in English 회고 생성",
          "보유 및 이용 기간: 요청 처리에 필요한 기간 및 각 제공업체의 정책에 따른 기간",
          "동의를 거부할 수 있으나, 이 경우 AI 피드백, AI 코치, 영어일기 피드백, Now in English 회고 기능 이용이 제한될 수 있습니다."
        ]
      },
      {
        title: "5-1. 오류 기록 서비스의 위탁 및 국외 이전",
        paragraphs: [
          "앱과 서버에서 발생한 오류를 파악하고 고치기 위해 오류 기록 서비스를 이용합니다.",
          "사용자가 입력한 영어 문장·일기 등 작성 내용, 이메일, 이름, IP 주소는 보내지 않으며, 보낸 정보는 오류 해결에만 씁니다."
        ],
        bullets: [
          "이전받는 자: Functional Software, Inc. (Sentry)",
          "이전 국가: 미국",
          "이전 항목: 오류 내용과 발생 위치, 오류 직전의 앱 동작 기록(화면 터치, 서버 요청 주소), 기기 모델, 운영체제·앱 버전, 발생 일시",
          "이전 일시 및 방법: 오류가 발생할 때 네트워크를 통해 전송",
          "이전 목적: 서비스 오류 파악 및 수정",
          "보유 및 이용 기간: 수집일로부터 최대 90일"
        ]
      },
      {
        title: "6. 개인정보의 파기절차 및 파기방법",
        bullets: [
          "보유기간이 지나거나 처리 목적이 달성되면 지체 없이 파기합니다.",
          "전자적 파일은 복구 또는 재생되지 않도록 안전한 방법으로 삭제합니다.",
          "종이 문서 등 출력물은 분쇄 또는 소각 등의 방법으로 파기합니다."
        ]
      },
      {
        title: "7. 정보주체의 권리 및 행사방법",
        paragraphs: [
          "이용자는 언제든지 자신의 개인정보에 대해 조회, 정정, 삭제, 처리정지, 동의 철회 및 회원 탈퇴를 요청할 수 있습니다.",
          "앱 내 계정 설정 또는 아래 문의처를 통해 권리 행사를 요청할 수 있습니다."
        ]
      },
      {
        title: "8. 개인정보의 안전성 확보조치",
        bullets: [
          "비밀번호 암호화 저장",
          "접근 권한 최소화",
          "인증정보 및 세션 관리",
          "보안 업데이트 및 기술적 보호조치 적용"
        ]
      },
      {
        title: "9. 만 14세 미만 아동의 가입 제한",
        paragraphs: [
          "WriteLoop는 만 14세 미만 아동의 회원가입을 허용하지 않습니다."
        ]
      },
      {
        title: "10. 문의처",
        bullets: [
          "개인정보 보호 담당자: WriteLoop 운영자",
          "문의 이메일: lwd33021@naver.com"
        ]
      },
      {
        title: "11. 처리방침 변경",
        paragraphs: [
          "본 방침은 관련 법령, 서비스 내용 또는 내부 정책에 따라 변경될 수 있으며, 중요한 변경이 있는 경우 앱 또는 관련 페이지를 통해 안내합니다.",
          "2026.10.23 개정: 국외 이전받는 자에서 Google LLC(Gemini API)를 삭제했습니다(더 이상 이용하지 않습니다). 처리하는 항목, 처리 목적, 국외 이전 항목에 영어일기, Now in English, Apple 로그인 정보를 실제 이용에 맞게 추가했습니다. 오류 기록 서비스(Sentry)의 위탁 및 국외 이전 항목을 추가했습니다."
        ]
      }
    ]
  },
  "privacy-consent": {
    id: "privacy-consent",
    title: "개인정보 수집·이용 동의",
    subtitle: "회원가입을 위해 필요한 최소 정보와 이용 목적을 안내합니다.",
    effectiveDate: "2026.04.11",
    sections: [
      {
        title: "수집·이용 목적",
        bullets: [
          "회원 식별, 회원가입 및 로그인",
          "계정 관리, 이메일 인증, 비밀번호 재설정",
          "영어 작문 피드백, 학습 기록 저장 및 AI 코치 기능 제공"
        ]
      },
      {
        title: "수집 항목",
        bullets: [
          "이메일 주소",
          "비밀번호",
          "닉네임(표시 이름)"
        ]
      },
      {
        title: "보유 및 이용 기간",
        paragraphs: [
          "회원 탈퇴 시까지 보관합니다. 다만, 관련 법령에 따라 보관이 필요한 경우 해당 기간 동안 보관한 뒤 파기합니다."
        ]
      },
      {
        title: "동의 거부 권리 및 불이익",
        paragraphs: [
          "이용자는 개인정보 수집·이용에 대한 동의를 거부할 권리가 있습니다.",
          "다만, 필수 항목에 동의하지 않으면 회원가입 및 기본 서비스 이용이 제한됩니다."
        ]
      }
    ]
  },
  "open-source-licenses": OPEN_SOURCE_LICENSES
};

export function getLegalDocument(id?: string | string[] | null) {
  const normalizedId = Array.isArray(id) ? id[0] : id;
  if (!normalizedId) {
    return null;
  }

  return LEGAL_DOCUMENTS[normalizedId as LegalDocumentId] ?? null;
}
