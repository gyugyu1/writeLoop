import { StyleSheet } from "react-native";
import { colors, inputFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { LAROOP_CARD_MIN, TALK_DOCK_MAX } from "./layout";

/** 단어 풀이 카드가 줄어들 수 있는 최소 높이(머리 줄·뜻 한 줄) */
const WORD_CARD_MIN = 96;

/** 이웃 대화창과 화면별 서브컴포넌트(대화·답장 쓰기·선물·내역)가 함께 쓰는 모양 */
export const sheetStyles = StyleSheet.create({
  modal: { flex: 1 },
  root: { flex: 1, justifyContent: "flex-end" },
  // 어둡게 덮지 않는 투명한 누름 판(대화 카메라가 비추는 위쪽 3D가 그대로 보인다)
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  stack: { flex: 1, justifyContent: "flex-end" },
  // 대화(최신 대사)는 화면 아래 48%까지만 차지해 위쪽 두 사람을 넓게 보인다(넘치면 판 안에서 스크롤).
  // 답장 쓰기·내역은 화면 높이의 65%(TALL_DOCK_RATIO, 픽셀)까지, 답장 쓰기는 키보드가 뜨면 늘어난다
  dock: { maxHeight: TALK_DOCK_MAX },
  dockExpanded: { maxHeight: "100%" },
  // 라룹이 귀띔 카드가 위에 떠 있는 동안: 자리가 모자라면 대화창(답장 칸)은 그대로 두고 카드가 줄어 안에서 스크롤한다
  dockFixed: { flexShrink: 0 },
  // 카드는 대화창 판과 좌우를 맞춘다
  laroopSlot: { flexShrink: 1, flexGrow: 0, minHeight: LAROOP_CARD_MIN, paddingHorizontal: space.sm, paddingBottom: space.sm },
  // 단어 풀이 카드: 대화창 바로 위에 붙이고, 자리가 모자라면 카드 안에서 스크롤한다
  wordSlot: { flexShrink: 1, flexGrow: 0, minHeight: WORD_CARD_MIN, justifyContent: "flex-end", paddingHorizontal: space.sm,
    paddingBottom: space.xs },
  sheet: { gap: space.sm },
  // 키보드가 떠 있으면 위 여백·간격을 줄여 쓰는 칸에 자리를 더 준다
  expanded: { gap: space.xs },
  scroll: { flexShrink: 1, flexGrow: 0 },
  // 대화 내역: 픽셀 maxHeight 안에서 자라고 줄지 않는다(안드로이드 Yoga가 0으로 줄이거나 내용 높이로 늘어 스크롤이 막히는 것을 막는다)
  historyScroll: { flexShrink: 0, flexGrow: 0 },
  content: { gap: space.sm, paddingBottom: space.xs },
  speech: { gap: space.sm },
  english: { ...type.question, fontSize: 18, lineHeight: 26, color: colors.ink },
  mine: { alignSelf: "flex-end", maxWidth: "92%", gap: 2, backgroundColor: colors.sunken, borderRadius: radius.field,
    paddingHorizontal: space.md, paddingVertical: space.sm },
  waiting: { flexDirection: "row", alignItems: "center", gap: space.sm },
  composeMiddle: { flexShrink: 1, flexGrow: 0, gap: space.sm },
  quoteBox: { flexGrow: 0, flexShrink: 0, backgroundColor: colors.paper, borderRadius: radius.field },
  // 이름 줄이 없어 대사가 칸 맨 위에서 바로 읽힌다
  quote: { gap: space.xs, paddingHorizontal: space.md, paddingVertical: space.sm },
  quoteScroll: { flexGrow: 0, flexShrink: 0 },
  // 번역 보기 칩은 대사를 다 읽은 자리(아래 오른쪽)에 스크롤 밖으로 고정한다(COMPOSE_QUOTE_CHIP_ROW)
  quoteFoot: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: space.sm, paddingBottom: space.sm },
  title: { ...type.guide, color: colors.ink, flexShrink: 1 },
  body: { ...type.body, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  group: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  composer: { zIndex: 1, gap: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderColor: colors.sunken },
  reply: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  // 입력 칸 바로 위 한 줄 도우미 툴바: 왼쪽 보조 칩(표현 힌트·라룹이 찬스), 오른쪽 끝 글자 수
  toolbar: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 30 },
  toolbarChips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexShrink: 1 },
  input: { ...inputFrame, ...type.body, color: colors.ink, flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm,
    minHeight: minTouch, maxHeight: 96, textAlignVertical: "top" },
  count: { ...type.caption, color: colors.inkMute, textAlign: "right", marginLeft: "auto", flexShrink: 0 },
  error: { ...type.label, color: colors.removed },
  giftRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: minTouch,
    backgroundColor: colors.paper, borderColor: colors.line, borderWidth: lineWidth, borderRadius: radius.field,
    paddingHorizontal: space.md, paddingVertical: space.sm },
  giftRowPressed: { backgroundColor: colors.sunken },
  giftName: { ...type.body, color: colors.ink, flexShrink: 1 },
  giftKind: { ...type.label, color: colors.inkSoft },
  giftActions: { flexDirection: "row", gap: space.sm },
  giftAction: { flex: 1 }
});
