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
  questionMeta: { ...type.caption, color: colors.inkMute },
  translationToggle: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center" },
  translationToggleText: { ...type.label, color: colors.ink, textDecorationLine: "underline" },
  stamps: { marginTop: space.xs },
  // 위에 고정되는 질문 줄: 왼쪽 닫기, 오른쪽 질문. 아래 스크롤 내용과 가는 선으로 나뉜다
  pinned: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    backgroundColor: colors.ground,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.sunken
  },
  pinnedBody: { flex: 1, minHeight: 48, justifyContent: "center", gap: space.xs },

  // 태그 연습
  tagCard: { gap: space.sm },
  tagTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  tagBody: { ...type.caption, color: colors.inkSoft },

  // 말풍선 안
  missionTitle: { ...type.mission, color: colors.ink },
  missionPromotedBody: { ...type.missionSub, color: colors.ink },
  missionBody: { ...type.bodySm, color: colors.inkSoft },
  bubbleNote: { ...type.bodySm, color: colors.inkSoft },
  missionBadge: {
    ...type.caption,
    alignSelf: "flex-start",
    color: colors.inkSoft,
    backgroundColor: colors.panel,
    borderRadius: radius.chip,
    overflow: "hidden",
    paddingHorizontal: space.sm,
    paddingVertical: 2
  },
  softCompleteLink: { flexDirection: "row", justifyContent: "center" },
  frameBox: {
    marginTop: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    backgroundColor: colors.panel,
    gap: 2
  },
  frameLabel: { ...type.captionStrong, color: colors.inkMute },
  frameText: { ...type.body, color: colors.ink },
  frameMeaning: { ...type.caption, color: colors.inkMute },
  slotHintToggle: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.sunken,
    paddingTop: space.xs
  },
  slotHintToggleText: { ...type.label, color: colors.inkSoft, flexShrink: 1 },
  slotHintExpanded: { gap: space.sm },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  loadingText: { flex: 1, gap: 2 },
  loadingTitle: { ...type.guide, color: colors.ink },
  loadingMessage: { ...type.note, color: colors.inkSoft },
  // 기다림 진행 단계(읽기 전용, 누르지 않는다): 칸 셋의 가는 막대와 그 아래 이름. 주황은 쓰지 않는다
  progressRow: { flexDirection: "row", gap: space.sm },
  progressItem: { flex: 1, gap: space.xs },
  progressBar: { height: 4, borderRadius: 2, backgroundColor: colors.stampEmpty },
  progressBarReached: { backgroundColor: colors.ink },
  progressLabel: { ...type.caption, color: colors.inkMute },
  progressLabelCurrent: { color: colors.ink, fontFamily: fontFamilyFor("700") },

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
  lastAnswerLabel: { ...type.captionStrong, color: colors.inkSoft },
  lastAnswerCollapsed: { paddingVertical: 0 },
  lastAnswerText: { ...type.body, color: colors.ink },
  // 지난 답의 한국어 해석. 모범답안 해석(modelAnswerKo)과 같은 크기·색
  lastAnswerKo: { ...type.note, color: colors.inkMute },
  // 차수 화살표 줄. 화살표는 터치 영역 48이고, 위아래 음수 여백으로 묶음 높이를 제목 한 줄만큼으로 둔다
  lastAnswerHeader: { flexDirection: "row", alignItems: "center", marginVertical: -space.md, marginRight: -space.sm },
  lastAnswerFoldHeader: { marginTop: 0 },
  lastAnswerHeaderLabel: { flex: 1 },
  attemptArrow: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
  attemptArrowDisabled: { opacity: 0.6 },
  resultRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  resultText: { ...type.note, color: colors.inkSoft, flex: 1 },
  resultTextResolved: { color: colors.added },
  resultTextPartial: { color: colors.ink },
  resultLabel: { ...type.note, color: colors.ink, fontFamily: fontFamilyFor("700") },
  // 잘한 점 한 줄(누르면 펼침). 터치 영역 48
  strengthRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
  // 인용 안 표시한 문장 바로 아래의 고친 문장 보기 단추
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
  standaloneFixBlock: { gap: space.md },
  // 지금·고친 문장 비교: 가라앉은 면 위에 면을 또 얹지 않고 가는 가름줄로 나눈다
  swap: {},
  swapRow: { paddingVertical: space.sm, gap: 2 },
  swapRowAfter: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  swapLabel: { ...type.captionStrong, color: colors.inkMute },
  swapText: { ...type.body, color: colors.ink },
  // 지금 답을 위 인용에 보였을 때 고친 문장만 두는 면
  revisedFace: { paddingVertical: space.sm, gap: 2 },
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
  addedText: { color: colors.added, fontFamily: fontFamilyFor("700"), backgroundColor: colors.addedBg },
  correctionList: {},
  // 교정 하나: 면도 테두리도 없는 줄. 지난 답 묶음의 가라앉은 면 위에서 stampEmpty 가는 가름줄로 나눈다(이름은 묶음 머리에 한 번만)
  correction: { paddingVertical: space.sm, gap: space.xs },
  correctionDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  correctionBadge: { ...type.captionStrong, color: colors.inkSoft },
  correctionBadgeFocus: { color: colors.ink },
  correctionSwap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: 2 },
  correctionBefore: { ...type.body, color: colors.removed, textDecorationLine: "line-through" },
  correctionAfter: { ...type.body, color: colors.added, fontFamily: fontFamilyFor("700") },
  revealButton: {
    alignSelf: "flex-start",
    minHeight: minTouch,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  revealButtonText: { ...type.label, color: colors.ink },
  correctionReason: { ...type.note, color: colors.inkSoft },
  textToggle: { alignSelf: "flex-start", minHeight: minTouch, justifyContent: "center" },
  textToggleText: { ...type.label, color: colors.ink, textDecorationLine: "underline" },
  whyBox: { gap: 2 },
  whyLabel: { ...type.captionStrong, color: colors.inkMute },
  whyText: { ...type.bodySm, color: colors.inkSoft },
  pressed: { opacity: 0.7 },

  // 접는 칸(알아 두면 좋은 것, 더 다듬어 보기, 모범답안)
  foldHeader: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm
  },
  foldTitle: { ...type.labelStrong, color: colors.ink, flexShrink: 1 },
  foldBody: { gap: space.md },
  refinePanel: { gap: space.sm },
  refineGuideGroup: { gap: space.sm },
  refineGuideText: { ...type.title, lineHeight: 24, color: colors.ink },
  refineFrameGroup: { gap: space.xs },
  plusDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: 2
  },
  plusDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.stampEmpty,
    opacity: 0.45
  },
  plusDividerSymbol: {
    ...type.caption,
    lineHeight: 16,
    color: colors.inkMute
  },
  otherPhrasesSection: { marginTop: space.sm },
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
  // 제출해 처리 중이면 칸이 흐려져 잠긴 것이 한눈에 보인다
  inputFrameLocked: { borderColor: colors.stampEmpty, opacity: 0.55 },
  input: {
    ...type.body,
    color: colors.ink,
    minHeight: 132,
    padding: 0
  },
  // 내 답 칸: 기본 높이를 낮춰(132 → 88) 첫 화면에서 아래 힌트 트레이의 셋째 줄 칩이 제출 버튼 줄에 걸려 잘리지 않게 한다.
  // 글이 길어지면 칸이 늘어난다. AI 코치 창의 질문 칸(input)은 그대로 둔다
  answerInput: { minHeight: 88 },
  inputFooter: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  inputMeta: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  draftBadge: { ...type.caption, color: colors.inkSoft },
  draftBadgeError: { color: colors.removed, fontFamily: fontFamilyFor("700") },
  wordCount: { ...type.caption, color: colors.inkMute },
  coachButton: {
    minHeight: minTouch,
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

  // 모범답안
  modelAnswerEn: { ...type.body, color: colors.ink },
  modelAnswerKo: { ...type.note, color: colors.inkMute },

  // 완료 화면: 대표 업그레이드 표현 1개 기본 노출
  featuredRefinement: { gap: space.sm },
  featuredRefinementSaved: { borderColor: colors.added },
  featuredRefinementRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  featuredRefinementBody: { flex: 1, minHeight: minTouch, justifyContent: "center", gap: 2 },
  featuredRefinementLabel: { ...type.captionStrong, color: colors.inkMute },
  featuredRefinementPhrase: { ...type.title, color: colors.ink },
  featuredRefinementMeaning: { ...type.note, color: colors.inkSoft },
  featuredRefinementGuidance: { ...type.caption, color: colors.inkSoft },
  featuredRefinementHintRow: { flexDirection: "row", alignItems: "center", gap: space.xs, marginTop: space.xs },
  featuredRefinementHint: { ...type.captionStrong, color: colors.inkMute },
  featuredRefinementSave: {
    minWidth: minTouch,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center"
  },
  featuredRefinementSaveFace: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  featuredRefinementSaveFaceSaved: { borderColor: colors.added, backgroundColor: colors.addedBg },
  featuredRefinementExampleBox: {
    gap: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty,
    paddingTop: space.sm
  },
  featuredRefinementExampleLabel: { ...type.captionStrong, color: colors.inkMute },
  featuredRefinementExample: { ...type.note, color: colors.ink },

  // 관용 통과(Soft Pass) 비차단 팁
  minorTipsStandalone: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  minorTipsInline: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty,
    paddingTop: space.sm,
    gap: space.xs
  },
  minorTipsTitle: { ...type.captionStrong, color: colors.inkSoft },
  minorTipItem: { paddingVertical: space.xs, gap: 2 },
  minorTipDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },

  // 바닥 줄
  bottomPrimary: { flex: 1 },
  bottomSecondary: { flexShrink: 0 },
  // 작문 취소 글자 링크: 배경·테두리 없이 글자만, 누르는 영역은 48
  textLink: {
    alignSelf: "center",
    minHeight: minTouch,
    paddingHorizontal: space.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm
  },
  textLinkBlocked: { opacity: 0.6 },
  textLinkText: { ...type.label, color: colors.inkSoft, textDecorationLine: "underline" },

  // 빈 화면과 불러오는 중
  emptyTitle: { ...type.title, color: colors.ink },
  emptyBody: { ...type.bodySm, color: colors.inkSoft },
  loadingCard: { minHeight: 160, alignItems: "center", justifyContent: "center" }
});
