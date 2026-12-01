import { StyleSheet } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 도장 카드 화면(질문 하나 = 도장 카드 한 장)의 모양. 값은 src/theme/loop-card.ts의 공통 값만 쓴다.
// 큰 제목은 말풍선 안의 미션 제목 하나다. 나머지 라벨은 14/600, 본문은 16/500으로 낮춘다.
export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  keyboardFrame: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
    gap: space.lg
  },

  // 도장 카드
  card: { gap: space.sm, paddingVertical: space.lg },
  question: { ...type.question, color: colors.ink },
  questionKo: { ...type.caption, color: colors.inkMute },
  translationToggle: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
  translationToggleText: { ...type.label, color: colors.ink, textDecorationLine: "underline" },
  stamps: { marginTop: space.xs },

  // 태그 연습
  tagCard: { gap: space.sm },
  tagTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  tagBody: { ...type.caption, color: colors.inkSoft },

  // 말풍선 안
  missionTitle: { ...type.mission, color: colors.ink },
  missionBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  bubbleNote: { ...type.caption, color: colors.inkMute },
  frameBox: {
    marginTop: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    backgroundColor: colors.panel,
    gap: 2
  },
  frameLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  frameText: { ...type.body, color: colors.ink },
  frameMeaning: { ...type.caption, color: colors.inkMute },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  loadingText: { flex: 1, gap: 2 },
  loadingTitle: { ...type.guide, color: colors.ink },
  loadingMessage: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },

  // 지난 답
  // 다시 쓰기에서 쓰기 칸 아래로 옮긴 지금 차수의 잘한 점. 인용 묶음과 같은 가라앉은 면
  strengthNote: {
    borderRadius: radius.panel,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.lg,
    paddingVertical: space.xs
  },
  lastAnswer: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.sm
  },
  lastAnswerLabel: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  lastAnswerText: { ...type.body, color: colors.ink },
  // 지난 답의 한국어 해석. 모범답안 해석(modelAnswerKo)과 같은 크기·색
  lastAnswerKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  // 차수 화살표 줄. 화살표는 터치 영역 48이고, 위아래 음수 여백으로 묶음 높이를 제목 한 줄만큼으로 둔다
  lastAnswerHeader: { flexDirection: "row", alignItems: "center", marginVertical: -space.md, marginRight: -space.sm },
  lastAnswerHeaderLabel: { flex: 1 },
  attemptArrow: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  attemptArrowDisabled: { opacity: 0.6 },
  resultRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  resultText: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft, flex: 1 },
  resultTextResolved: { color: colors.added },
  resultTextPartial: { color: colors.ink },
  resultLabel: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.ink, fontFamily: fontFamilyFor("700") },
  // 잘한 점 한 줄(누르면 펼침)
  strengthRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 32 },
  // 인용 안 표시한 문장 바로 아래의 고친 문장 보기 단추
  quoteRevealButton: { alignSelf: "flex-start", marginTop: space.sm },
  // 인용 안에서 펼쳐 본 고친 문장. 면을 겹치지 않고 얇은 가름줄로 나눈다
  quoteRevised: {
    gap: 2,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty
  },
  // 접었을 때는 '잘한 점'과 내용을 한 줄에, 펼치면 내용을 이름 아래로 내린다
  strengthBody: { flex: 1, flexDirection: "row", alignItems: "baseline", gap: space.sm },
  strengthBodyOpen: { flexDirection: "column", alignItems: "flex-start", gap: 2 },

  // 고칠 곳
  // 지난 답 묶음 안에서 인용·해석과 얇은 가름줄로 나눈다(면을 겹겹이 두르지 않는다)
  fixBlock: {
    gap: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty
  },
  swap: {
    borderRadius: radius.field,
    backgroundColor: colors.panel,
    overflow: "hidden"
  },
  swapRow: { paddingVertical: space.md, paddingHorizontal: space.lg, gap: 2 },
  swapRowAfter: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  swapLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  swapText: { ...type.body, color: colors.ink },
  // 지금 답을 위 인용에 보였을 때 고친 문장만 두는 면
  revisedFace: {
    borderRadius: radius.field,
    backgroundColor: colors.panel,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: 2
  },
  removedText: {
    color: colors.removed,
    backgroundColor: colors.highlight,
    textDecorationLine: "line-through"
  },
  // 넣을 자리 표시: 지울 글자 없이 고칠 곳 바탕만 칠한 빈칸. 밑줄로 빈칸임을 보인다
  insertMarkBlank: { fontFamily: fontFamilyFor("500") },
  insertMark: {
    fontFamily: fontFamilyFor("500"),
    backgroundColor: colors.highlight,
    textDecorationLine: "underline",
    textDecorationColor: colors.removed
  },
  addedText: { color: colors.added, fontFamily: fontFamilyFor("700"), backgroundColor: "#E3F0DD" },
  correctionList: { gap: space.sm },
  // 교정 하나: 테두리 없는 크림 면(1px 흰 카드를 쓰지 않는다). 지난 답 묶음의 가라앉은 면 위에 놓인다
  correction: {
    borderRadius: radius.field,
    backgroundColor: colors.panel,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  correctionBadge: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  correctionBadgeFocus: { color: colors.ink },
  correctionSwap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: 2 },
  correctionBefore: { ...type.body, color: colors.removed, textDecorationLine: "line-through" },
  correctionAfter: { ...type.body, color: colors.added, fontFamily: fontFamilyFor("700") },
  correctionReason: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  revealButton: {
    minHeight: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center"
  },
  revealButtonText: { ...type.label, color: colors.ink },
  textToggle: { alignSelf: "flex-start", minHeight: minTouch - 8, justifyContent: "center" },
  textToggleText: { ...type.label, color: colors.ink, textDecorationLine: "underline" },
  whyBox: { gap: 2 },
  whyLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  whyText: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  pressed: { opacity: 0.7 },

  // 접는 칸(알아 두면 좋은 것, 더 다듬어 보기, 모범답안)
  foldHeader: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm
  },
  foldTitle: { ...type.label, fontSize: 15, color: colors.ink, fontFamily: fontFamilyFor("700"), flexShrink: 1 },
  foldBody: { gap: space.md },
  refinePanel: { gap: space.sm },
  fold: { paddingVertical: space.xs },
  foldOpen: { paddingBottom: space.lg },
  refineTitle: { ...type.title, color: colors.ink },

  // 쓰기 칸
  field: { gap: space.sm },
  fieldLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  inputFrame: {
    borderRadius: radius.field,
    borderWidth: 2.5,
    borderColor: colors.accent,
    backgroundColor: colors.paper,
    paddingTop: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.sm
  },
  inputFrameLocked: { borderColor: colors.stampEmpty },
  input: {
    ...type.body,
    color: colors.ink,
    minHeight: 132,
    padding: 0
  },
  inputFooter: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  inputMeta: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  draftBadge: { ...type.caption, color: colors.inkSoft },
  draftBadgeError: { color: colors.removed, fontFamily: fontFamilyFor("700") },
  wordCount: { ...type.caption, color: colors.inkMute },
  coachButton: {
    minHeight: 40,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  coachButtonText: { ...type.label, color: colors.ink },
  errorText: { ...type.label, color: colors.removed },

  // 표현 칩
  chipGroup: { gap: space.sm },
  chipGroupLabel: { ...type.label, color: colors.inkSoft },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: radius.chip,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    overflow: "hidden",
    maxWidth: "100%",
    flexShrink: 1
  },
  chipSaved: { borderColor: colors.added },
  chipInsert: {
    minHeight: 40,
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md,
    justifyContent: "center",
    // flexGrow를 주지 않는다. 안드로이드에서 칩이 한 줄에 둘 이상 들어갈 때 줄 높이를 칩마다 한 줄씩으로 잘못 재서
    // 칩 줄 아래에 빈 공간이 생긴다(2026-11-30 폰에서 확인)
    flexShrink: 1
  },
  chipText: { ...type.label, color: colors.ink },
  chipMeaning: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkMute },
  chipSave: {
    minWidth: 40,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.stampEmpty
  },

  // 모범답안
  modelAnswerEn: { ...type.body, color: colors.ink },
  modelAnswerKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },

  // 바닥 줄
  bottomSecondary: { flexShrink: 0 },
  bottomPrimary: { flex: 1 },
  cancelButton: { alignSelf: "center", minWidth: 160 },

  // 빈 화면과 불러오는 중
  emptyTitle: { ...type.title, color: colors.ink },
  emptyBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  loadingCard: { minHeight: 160, alignItems: "center", justifyContent: "center" },

  // 차수 다시 보기
  sheetRoot: { flex: 1, backgroundColor: colors.ground },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  sheetTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink, flexShrink: 1 },
  sheetContent: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.lg }
});
