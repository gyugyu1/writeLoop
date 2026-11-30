import { StyleSheet } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 영어일기 화면(작성·피드백·다시 쓰기·읽기 전용)의 모양. 값은 src/theme/loop-card.ts의 공통 값만 쓴다.
// 큰 제목은 화면에 하나(말풍선 안의 안내 제목, 읽기 전용은 일기 제목)다.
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
  bubbleNote: { ...type.caption, color: colors.inkMute },
  bubbleMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  scorePill: {
    alignSelf: "flex-start",
    paddingVertical: 2,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.panel,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty
  },
  scorePillText: { ...type.label, color: colors.inkSoft },
  starterBox: {
    marginTop: space.xs,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.chip,
    backgroundColor: colors.panel,
    gap: 2
  },
  starterLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  starterText: { ...type.body, color: colors.ink },

  // 받은 룹
  loopNotice: {
    alignSelf: "flex-start",
    paddingVertical: space.xs + 2,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.accent,
    backgroundColor: colors.paper
  },
  loopNoticeText: { ...type.title, color: colors.accentInk },

  // 일기장 머리(날짜·제목·기분)
  pageCard: { gap: space.sm, paddingVertical: space.lg },
  metaRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  metaLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700"), minWidth: 32 },
  dateInput: {
    ...type.label,
    flex: 1,
    color: colors.ink,
    minHeight: 40,
    paddingVertical: space.xs,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
  },
  titleInput: {
    ...type.question,
    color: colors.ink,
    minHeight: minTouch,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper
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
    gap: space.xs
  },
  coachButtonText: { ...type.label, color: colors.ink },
  pressed: { opacity: 0.7 },
  errorText: { ...type.label, color: colors.removed },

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
    backgroundColor: colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty
  },
  readMoodChipText: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  readBody: {
    borderRadius: radius.field,
    backgroundColor: colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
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
  fixCard: {
    borderRadius: radius.field,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.sm
  },
  fixTitle: { ...type.label, color: colors.accentInk, fontFamily: fontFamilyFor("700") },
  repairBox: { gap: space.xs },
  originalText: { ...type.body, color: colors.inkSoft },
  revisedText: { ...type.body, color: colors.ink },
  diaryRemovedText: {
    color: colors.removed,
    backgroundColor: colors.highlight,
    textDecorationLine: "line-through"
  },
  diaryAddedText: { color: colors.added, fontFamily: fontFamilyFor("700"), backgroundColor: "#E3F0DD" },
  fixSupport: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  exampleText: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink, fontStyle: "italic" },
  expressionList: { gap: space.sm },
  expressionCard: {
    borderRadius: radius.field,
    backgroundColor: colors.paper,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    paddingVertical: space.sm + 2,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    gap: 2
  },
  expressionCardSaved: { borderColor: colors.added },
  expressionHeaderRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  expressionText: { ...type.body, flex: 1, color: colors.ink, fontFamily: fontFamilyFor("700") },
  expressionMeaning: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft, paddingRight: space.sm },
  expressionSaveButton: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  },
  expressionSaveButtonSaved: { backgroundColor: "#E3F0DD" },
  flowGroup: { gap: space.xs },
  flowSubTitle: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  flowItemText: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  flowItemLabel: { fontFamily: fontFamilyFor("700"), color: colors.inkSoft },
  ideaItem: { gap: 2 },
  ideaTitle: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink, fontFamily: fontFamilyFor("700") },
  ideaNote: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  missionBlock: {
    borderRadius: radius.field,
    borderWidth: 2.5,
    borderColor: colors.accent,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  missionLabel: { ...type.caption, color: colors.accentInk, fontFamily: fontFamilyFor("700") },
  missionText: { ...type.body, color: colors.ink, fontFamily: fontFamilyFor("600") }
});
