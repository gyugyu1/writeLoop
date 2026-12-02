import { StyleSheet } from "react-native";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 지금 영어로 화면의 모양. 값은 src/theme/loop-card.ts의 공통 값만 쓴다.
// 큰 제목은 화면에 하나(쓰기 판의 질문)다. 제목 위 작은 라벨(눈썹 라벨)은 두지 않는다.
export const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  screen: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: 120,
    gap: space.lg
  },
  writeSection: { gap: space.md },
  loadingRow: { minHeight: 32, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
  buttonDisabled: { opacity: 0.5 },

  // 쓰기 판
  composerCard: { gap: space.md, paddingVertical: space.lg },
  heroTitle: { ...type.mission, color: colors.ink },
  heroBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  coachHint: { ...type.caption, color: colors.inkMute },
  coachHintHidden: { opacity: 0 },
  polishModeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderRadius: radius.field,
    backgroundColor: colors.highlight,
    paddingVertical: space.sm,
    paddingLeft: space.md,
    paddingRight: space.sm
  },
  polishModeCopy: { flex: 1, gap: 2 },
  polishModeLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  polishModeBody: { ...type.caption, color: colors.inkSoft },
  inputFrame: {
    borderRadius: radius.field,
    borderWidth: 2.5,
    borderColor: colors.accent,
    backgroundColor: colors.paper,
    paddingTop: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.sm
  },
  input: { ...type.body, color: colors.ink, minHeight: 112, padding: 0 },
  inputFooter: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  inputCounter: { ...type.caption, flex: 1, color: colors.inkMute },
  // 저장 직후 하단 고정 줄: 주 버튼(한 줄 더 쓰기)이 남은 폭을 쓴다
  savedPrimary: { flex: 1 },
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
  statusText: { ...type.label, color: colors.inkSoft, fontFamily: fontFamilyFor("500") },
  savedNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.added,
    backgroundColor: colors.panel,
    paddingVertical: space.md,
    paddingHorizontal: space.md
  },
  savedNoticeText: { ...type.label, flex: 1, color: colors.ink, fontFamily: fontFamilyFor("700") },

  // 방금 문장 코치(라룹이 말풍선)
  instantStack: { gap: space.md },
  instantLoadingRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  // 글자가 말풍선 오른쪽 테두리에 닿지 않게 남은 폭 안에서 줄을 바꾼다(2026-12-02 점검)
  instantLoadingText: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft, flex: 1, flexShrink: 1, paddingRight: space.sm },
  instantTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  instantBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  quote: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: 2
  },
  quoteLabel: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  quoteText: { ...type.body, color: colors.ink },
  suggestionBox: {
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  blockLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  suggestionText: { ...type.body, color: colors.added, fontFamily: fontFamilyFor("700") },
  suggestionTranslation: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  plainSection: { gap: 2 },
  sectionBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  expressionBox: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg,
    gap: 2
  },
  expressionText: { ...type.body, color: colors.ink, fontFamily: fontFamilyFor("700") },
  expressionMeaning: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  // 예문은 기울임 대신 옅은 글자색으로 구별한다(앱 글꼴에 기울임이 없어 Android가 세리프 글꼴로 바꿔 그림)
  expressionExample: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  errorText: { ...type.label, color: colors.removed },
  instantActions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  instantActionButton: { flexGrow: 1 },
  textAction: { alignSelf: "center", minHeight: minTouch, justifyContent: "center", paddingHorizontal: space.md },
  textActionText: { ...type.label, color: colors.inkSoft, textDecorationLine: "underline" },

  // 알림 요약 줄
  reminderRow: {
    minHeight: minTouch + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderRadius: radius.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg
  },
  reminderCopy: { flex: 1, gap: 2 },
  reminderTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  reminderMeta: { ...type.caption, color: colors.inkSoft },
  // 알림 상태는 누르는 줄 안의 값이라 알약(누르는 모양)이 아닌 글자다(2026-12-02 점검)
  stateValue: { ...type.label, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  stateValueOn: { color: colors.added },

  // 기록 보기
  listSection: { gap: space.md },
  listHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  listHeaderCopy: { flex: 1, gap: 2 },
  sectionTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  listMeta: { ...type.caption, color: colors.inkSoft },
  calendarOpenButton: {
    minHeight: minTouch,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  calendarOpenButtonText: { ...type.button, color: colors.ink },
  historyTabs: {
    flexDirection: "row",
    gap: space.sm,
    padding: space.xs,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  historyTab: {
    flex: 1,
    minHeight: minTouch - space.xs * 2,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  },
  historyTabActive: { backgroundColor: colors.ink },
  historyTabText: { ...type.label, color: colors.inkSoft },
  historyTabTextActive: { color: colors.panel, fontFamily: fontFamilyFor("700") },

  // 돌아보기
  reflectionStack: { gap: space.md },
  reflectionCard: { gap: space.sm },
  reflectionTitle: { ...type.title, color: colors.ink },
  reflectionBody: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  reflectionSentenceList: { gap: 0 },
  reflectionSentenceItem: { paddingVertical: space.sm, gap: 2 },
  reflectionSentenceItemWithBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  reflectionTime: { ...type.caption, color: colors.inkMute },
  reflectionEntryText: { ...type.body, color: colors.ink },
  reflectionHighlightItem: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
  reflectionHighlightBullet: { ...type.caption, color: colors.ink, fontFamily: fontFamilyFor("800"), minWidth: 14 },
  reflectionHighlightItemText: { ...type.body, flex: 1, fontSize: 15, lineHeight: 22, color: colors.ink },
  reflectionClosing: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  reflectionExpressionList: { gap: space.sm },
  reflectionExpressionCard: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg,
    gap: 2
  },
  reflectionExpressionHeader: { flexDirection: "row", alignItems: "center", gap: space.sm },
  reflectionExpressionText: { ...type.body, flex: 1, color: colors.ink, fontFamily: fontFamilyFor("700") },
  reflectionSaveButton: {
    minHeight: 40,
    minWidth: 72,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  reflectionSaveButtonSaved: { borderColor: colors.added, backgroundColor: "#E3F0DD" },
  reflectionSaveText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  reflectionSaveTextSaved: { color: colors.added },

  // 타임라인
  timelineList: { gap: space.lg },
  timelineGroup: { gap: space.sm },
  timelineGroupHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
  timelineDateLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  timelineCount: { ...type.caption, color: colors.inkMute },
  entryList: { gap: space.sm },
  entryCard: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.xs
  },
  entryTime: { ...type.caption, color: colors.inkMute },
  entryText: { ...type.body, color: colors.ink },
  polishedComparison: { gap: space.xs },
  polishedKicker: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  polishedRow: { gap: 2 },
  polishedAfterRow: { paddingTop: space.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  polishedLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  polishedBeforeText: { ...type.body, color: colors.inkSoft, textDecorationLine: "line-through" },
  polishedAfterText: { ...type.body, color: colors.ink, fontFamily: fontFamilyFor("600") },
  emptyListTitle: { ...type.guide, color: colors.ink },
  emptyListBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },

  // 창(알림 설정, 달력)
  overlay: { flex: 1, justifyContent: "center" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  modalFrame: { paddingHorizontal: space.lg },
  modalCard: { gap: space.md, paddingVertical: space.lg },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  modalTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink, flex: 1 },
  modalBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  modalMeta: { ...type.label, color: colors.inkSoft },
  settingBlock: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    gap: space.sm
  },
  settingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  settingCopy: { flex: 1, gap: 2 },
  settingTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  settingBody: { ...type.caption, color: colors.inkSoft },
  segment: {
    flexDirection: "row",
    gap: space.sm,
    padding: space.xs,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  segmentOption: {
    flex: 1,
    minHeight: minTouch - space.xs * 2,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  },
  segmentOptionActive: { backgroundColor: colors.ink },
  segmentOptionText: { ...type.label, color: colors.inkSoft },
  segmentOptionTextActive: { color: colors.panel, fontFamily: fontFamilyFor("700") },
  stepperRow: { flexDirection: "row", gap: space.md },
  stepper: { flex: 1, gap: space.xs },
  stepperLabel: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  stepperControl: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  stepperButton: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  stepperButtonDisabled: { borderColor: colors.disabled },
  stepperValue: { ...type.title, color: colors.ink, textAlign: "center", flexShrink: 1 },
  calendarFooterMeta: { ...type.caption, color: colors.inkMute }
});
