import { StyleSheet } from "react-native";
import { colors, inputLineFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 영어일기 화면(작성·피드백·다시 쓰기·읽기 전용)의 모양. 값은 src/theme/loop-card.ts의 공통 값만 쓴다.
// 큰 제목은 화면에 하나(말풍선 안의 안내 제목, 읽기 전용은 일기 제목)다.
export const REVEAL_TOGGLE_HEIGHT = 36;

export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  keyboardFrame: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.xxl,
    gap: space.lg
  },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  gateShell: { flex: 1, paddingHorizontal: space.lg, justifyContent: "center" },
  gateTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  gateBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  gateActions: { flexDirection: "row", gap: space.md, marginTop: space.xs },
  gateSecondary: { flexShrink: 0 },
  gatePrimary: { flex: 1 },

  // 말풍선 안
  bubbleTitle: { ...type.mission, color: colors.ink },
  bubbleBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },

  // 피드백을 받은 뒤 접어 둔 일기장 머리(한 줄 요약)
  metaFold: { gap: space.sm },
  metaFoldRow: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.field,
    backgroundColor: colors.sunken
  },
  metaFoldSummary: { ...type.label, flex: 1, color: colors.ink },
  metaFoldAction: { ...type.label, color: colors.inkSoft, textDecorationLine: "underline" },

  // 일기장 머리(날짜·제목·기분)
  pageCard: { gap: space.sm, paddingVertical: space.lg },
  metaRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  metaLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700"), minWidth: 32 },
  // 한 줄 입력 칸은 모서리를 줄인 inputLineFrame(radius 18이면 높이 48 칸이 알약처럼 보인다)
  titleInput: {
    ...inputLineFrame,
    ...type.question,
    color: colors.ink,
    minHeight: minTouch,
    paddingVertical: space.sm,
    paddingHorizontal: space.md
  },
  moodScroll: { marginHorizontal: -space.lg },
  moodRow: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg },
  moodChip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  moodChipActive: { borderColor: colors.line, backgroundColor: colors.ink },
  moodChipText: { ...type.label, color: colors.inkSoft },
  moodChipTextActive: { color: colors.panel, fontFamily: fontFamilyFor("700") },

  // 쓰기 칸
  editor: { gap: space.sm },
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
  diaryInput: { ...type.body, color: colors.ink, minHeight: 220, padding: 0 },
  rewriteInput: { height: 144, minHeight: 144 },
  editorFooter: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  wordCount: { ...type.caption, flex: 1, color: colors.inkMute },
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
  pressed: { opacity: 0.7 },
  errorText: { ...type.label, color: colors.removed },
  editorError: { paddingHorizontal: space.lg, paddingVertical: space.sm },

  // 바닥 줄
  bottomSecondary: { flexShrink: 0 },
  bottomPrimary: { flex: 1 },
  textActionRow: { flexDirection: "row", justifyContent: "center", gap: space.lg },
  textAction: { minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.md },
  textActionText: { ...type.label, color: colors.inkSoft, textDecorationLine: "underline" },

  // 일기 삭제
  deleteArea: { alignItems: "center", paddingTop: space.sm },
  deleteButton: { minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.lg },
  deleteButtonText: { ...type.label, color: colors.removed },
  deleteButtonTextDisabled: { opacity: 0.45 },

  // 읽기 전용 일기장
  readCard: { gap: space.md, paddingVertical: space.lg },
  readTopRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.md },
  readTopCopy: { flex: 1, gap: space.xs },
  readDate: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  readTitle: { ...type.mission, fontSize: 22, lineHeight: 30, color: colors.ink },
  readMoodRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  readMoodChip: {
    paddingVertical: 2,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty
  },
  readMoodChipText: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  readBody: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  readDiaryText: { ...type.body, fontSize: 17, lineHeight: 28, color: colors.ink },
  readFooterRow: { flexDirection: "row", justifyContent: "space-between", gap: space.sm },
  readFooter: { ...type.caption, color: colors.inkMute },

  // 피드백(글 전체에 대한 피드백)
  feedbackStack: { gap: space.lg },
  feedbackHeadline: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  feedbackSummary: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  section: { gap: space.sm },
  sectionTitle: { ...type.label, fontSize: 15, color: colors.ink, fontFamily: fontFamilyFor("700") },
  strengthBlock: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  bulletText: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  // 교정 묶음: 테두리 없는 가라앉은 면 하나, 교정 사이는 stampEmpty 가는 가름줄
  fixGroup: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.lg
  },
  fixRow: { paddingVertical: space.md, gap: space.sm },
  fixRowDivided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  fixTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  originalText: { ...type.body, color: colors.inkSoft },
  revisedText: { ...type.body, color: colors.ink },
  diaryRemovedText: {
    color: colors.removed,
    backgroundColor: colors.highlight,
    textDecorationLine: "line-through"
  },
  diaryAddedText: { color: colors.added, fontFamily: fontFamilyFor("700"), backgroundColor: colors.addedBg },
  fixSupport: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  // 예문은 기울임 대신 옅은 글자색으로 구별한다(앱 글꼴에 기울임이 없어 Android가 세리프 글꼴로 바꿔 그림)
  exampleText: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  // 표현 칩 줄(공용 PhraseChip이 감싸 흐른다)
  expressionList: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  ideaSectionDivided: {
    marginTop: space.xs,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty
  },
  ideaItem: { gap: 2 },
  ideaTitle: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink, fontFamily: fontFamilyFor("700") },
  ideaNote: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  detailToggle: { alignSelf: "flex-start", justifyContent: "center", minHeight: minTouch, minWidth: minTouch },
  // 고친 문장 보기: 문답의 '모범 답 보기'처럼 가는 선 알약. 보이는 높이는 36이고 터치 영역은 hitSlop으로 48을 채운다
  revealToggle: {
    alignSelf: "flex-start",
    justifyContent: "center",
    minHeight: REVEAL_TOGGLE_HEIGHT,
    minWidth: minTouch,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  revealToggleText: { ...type.captionStrong, color: colors.ink },
  // 원문과 고친 문장 사이의 방향 표시
  revisedMarker: { flexDirection: "row", alignItems: "center", gap: space.xs },
  revisedMarkerText: { ...type.caption, color: colors.inkMute },
  // 다시 써보기 미션: 판 안 묶음이라 테두리 없는 가라앉은 면. 주황은 지금 쓰는 쓰기 칸·주 버튼에만 쓴다(2026-12-01 화면 점검)
  missionBlock: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  missionLabel: { ...type.caption, color: colors.ink, fontFamily: fontFamilyFor("700") },
  missionText: { ...type.body, color: colors.ink, fontFamily: fontFamilyFor("600") },
  // 끝낸 일기의 지난 미션 기록
  missionRecord: { gap: 2 },
  missionRecordLabel: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.ink, fontFamily: fontFamilyFor("700") },
  missionRecordText: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },

  // 다시 쓰기 참고 패널은 편집 스크롤 밖에서 높이를 유지한다.
  rewriteWorkspace: { flex: 1, minHeight: 0 },
  referencePanel: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    borderRadius: radius.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    flexShrink: 0
  },
  referenceHeader: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingLeft: space.sm
  },
  referenceTitle: { ...type.label, flex: 1, paddingLeft: space.sm, color: colors.ink, fontFamily: fontFamilyFor("700") },
  referenceCollapse: { width: minTouch, minHeight: minTouch, alignItems: "center", justifyContent: "center" },
  referenceExpandText: { ...type.label, color: colors.inkSoft, paddingHorizontal: space.md },
  referenceTabs: {
    flex: 1,
    flexDirection: "row",
    borderRadius: radius.pill,
    backgroundColor: colors.sunken
  },
  referenceTab: {
    flex: 1,
    minHeight: minTouch,
    justifyContent: "center",
    paddingVertical: space.xs,
    paddingHorizontal: space.xs,
    borderRadius: radius.pill
  },
  referenceTabSelected: { backgroundColor: colors.ink },
  referenceTabText: { ...type.label, textAlign: "center", color: colors.inkSoft },
  referenceTabTextSelected: { color: colors.panel, fontFamily: fontFamilyFor("700") },
  referenceScroll: { flexGrow: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  referenceContent: { paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs }
});
