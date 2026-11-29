import { StyleSheet } from "react-native";
import { MOBILE_NAV_BOTTOM_SPACING } from "@/components/mobile-nav-bar";
import { colors, lineWidth, minTouch, panelShadow, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

// 기록 화면(src/app/records.tsx)과 그 조각·상세 창이 함께 쓰는 모양. 값은 src/theme/loop-card.ts의 공통 값만 쓴다.
// 크림 바탕에 진갈색 테두리 판, 알약 버튼. 주황은 빈 화면의 주 버튼과 상세 창의 이어 쓰기에만 쓴다.
// 기록 있는 날과 찍힌 차수는 도장 잉크(빨강)로 보인다.
const baseStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  screen: { flex: 1 },
  loadingState: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: MOBILE_NAV_BOTTOM_SPACING + space.xxl,
    gap: space.lg
  },
  pressed: { transform: [{ scale: 0.97 }] },

  // 프로필 판
  profileCard: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    gap: space.md,
    ...panelShadow
  },
  profileIdentity: { gap: 2 },
  name: { ...type.title, fontSize: 18, lineHeight: 24, fontFamily: fontFamilyFor("800"), color: colors.ink },
  email: { ...type.caption, color: colors.inkMute },
  metricRow: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md
  },
  metricCard: { flex: 1, alignItems: "center", gap: 2 },
  metricDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.stampEmpty },
  metricValue: { fontSize: 20, lineHeight: 26, fontFamily: fontFamilyFor("800"), color: colors.ink },
  metricLabel: { ...type.caption, color: colors.inkSoft, fontFamily: fontFamilyFor("600") },
  diaryShortcutButton: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: space.lg
  },
  diaryShortcutButtonText: { ...type.button, color: colors.ink, flex: 1 },

  // 빈 화면, 불러오는 중
  mascotEmpty: { gap: space.md },
  emptyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg
  },
  emptyCopy: { flex: 1, gap: 2 },
  emptyTitle: { ...type.title, fontSize: 17, lineHeight: 24, fontFamily: fontFamilyFor("800"), color: colors.ink },
  emptyBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  errorText: { ...type.label, fontFamily: fontFamilyFor("600"), color: colors.removed },

  // 탭 줄
  contentTabRow: {
    flexDirection: "row",
    gap: space.xs,
    padding: space.xs,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  contentTabButton: {
    flex: 1,
    minHeight: minTouch - 4,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xs
  },
  contentTabButtonActive: { backgroundColor: colors.sunken },
  contentTabButtonText: { ...type.label, color: colors.inkMute },
  contentTabButtonTextActive: { color: colors.ink, fontFamily: fontFamilyFor("800") },

  // 탭 안 머리
  historyBoard: { gap: space.md },
  sectionHeader: { gap: space.xs },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md
  },
  sectionHeaderCopy: { flex: 1, gap: 2 },
  sectionTitle: { ...type.title, fontSize: 18, lineHeight: 24, fontFamily: fontFamilyFor("800"), color: colors.ink },
  sectionMeta: { ...type.caption, color: colors.inkMute },
  calendarOpenButton: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs + 2,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.lg
  },
  calendarOpenButtonText: { ...type.button, fontSize: 15, color: colors.ink }
});

const listStyles = StyleSheet.create({
  // 날짜 묶음
  dateFeed: { gap: space.md },
  dateGroup: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    overflow: "hidden"
  },
  dateHeading: {
    minHeight: minTouch + 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm
  },
  dateHeadingCopy: { flex: 1, gap: 2 },
  dateTitle: { ...type.title, color: colors.ink },
  dateMeta: { ...type.caption, color: colors.inkMute },
  questionStack: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty
  },
  questionCard: {
    gap: space.xs + 2,
    paddingHorizontal: space.lg,
    paddingVertical: space.md + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.sunken
  },
  questionCardPressed: { backgroundColor: colors.sunken },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: space.xs + 2 },
  topicChip: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3
  },
  topicChipText: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.ink, fontFamily: fontFamilyFor("700") },
  neutralChip: {
    borderRadius: radius.pill,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3
  },
  neutralChipText: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  questionEn: { ...type.question, fontSize: 16, lineHeight: 23, color: colors.ink },
  questionKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  cardStamps: { marginTop: space.xs },
  showMoreButton: {
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.xl
  },
  showMoreButtonBusy: { borderColor: colors.stampEmpty },
  showMoreButtonText: { ...type.button, color: colors.ink },

  // 영어조각
  nowRecordCard: {
    gap: 2,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.sunken
  },
  nowRecordTime: { ...type.caption, color: colors.inkMute, fontFamily: fontFamilyFor("600") },
  nowRecordText: { ...type.body, color: colors.ink },

  // 저장 표현
  savedExpressionControls: { gap: space.sm + 2 },
  savedExpressionSearchInput: {
    ...type.body,
    minHeight: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    color: colors.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm
  },
  savedExpressionFilterRow: { gap: space.sm, paddingRight: space.lg },
  savedExpressionFilterChip: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs + 2,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md + 2
  },
  savedExpressionFilterChipActive: { backgroundColor: colors.sunken, borderColor: colors.line },
  savedExpressionFilterChipText: { ...type.label, color: colors.inkSoft },
  savedExpressionFilterChipTextActive: { color: colors.ink, fontFamily: fontFamilyFor("800") },
  savedExpressionFilterChipCount: { ...type.caption, fontSize: 12, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  savedExpressionFilterChipCountActive: { color: colors.ink },
  savedExpressionFilterSummaryGroup: { gap: space.sm },
  savedExpressionFilterSummaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md
  },
  savedExpressionFilterSummaryText: { ...type.caption, flex: 1, color: colors.inkSoft },
  savedExpressionFilterClearText: {
    ...type.label,
    color: colors.ink,
    fontFamily: fontFamilyFor("700"),
    textDecorationLine: "underline"
  },
  savedExpressionTagPracticeLink: {
    alignSelf: "flex-start",
    minHeight: minTouch - 8,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.lg
  },
  savedExpressionTagPracticeLinkDisabled: { borderColor: colors.disabled },
  savedExpressionTagPracticeLinkText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  savedExpressionTagPracticeLinkTextDisabled: { color: colors.inkMute, textDecorationLine: "none" },
  savedExpressionList: { gap: space.md },
  savedExpressionCard: {
    gap: space.sm,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingVertical: space.md + 2,
    paddingHorizontal: space.lg
  },
  savedExpressionHeaderRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  savedExpressionHeaderAside: { alignItems: "flex-end", gap: 2 },
  savedExpressionMetaWrap: { flex: 1, gap: space.sm },
  savedExpressionText: { ...type.question, fontSize: 18, lineHeight: 25, fontFamily: fontFamilyFor("800"), color: colors.ink },
  savedExpressionSaveCount: { ...type.caption, fontSize: 12, color: colors.inkMute, fontFamily: fontFamilyFor("700") },
  savedExpressionDeleteButton: {
    width: minTouch,
    height: minTouch,
    marginRight: -space.md,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center"
  },
  savedExpressionMeaning: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  savedExpressionTagRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.xs + 2 },
  savedExpressionTagChip: {
    borderRadius: radius.pill,
    backgroundColor: colors.sunken,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.sunken,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 3
  },
  savedExpressionTagChipActive: { borderColor: colors.line, backgroundColor: colors.paper },
  savedExpressionTagChipText: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  savedExpressionTagChipTextActive: { color: colors.ink, fontFamily: fontFamilyFor("800") },
  savedExpressionExample: {
    ...type.caption,
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft,
    borderRadius: radius.field,
    backgroundColor: colors.paper,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    overflow: "hidden"
  },
  savedExpressionExampleHighlight: { fontFamily: fontFamilyFor("800"), color: colors.ink },
  savedExpressionActionRow: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: space.lg,
    flexWrap: "wrap"
  },
  savedExpressionPromptLink: { minHeight: 40, justifyContent: "center" },
  savedExpressionPromptLinkText: {
    ...type.label,
    fontSize: 13,
    color: colors.inkSoft,
    fontFamily: fontFamilyFor("700"),
    textDecorationLine: "underline"
  },
  savedExpressionPracticeButton: { minHeight: 40, justifyContent: "center", alignSelf: "flex-start" },
  savedExpressionPracticeButtonInline: { minHeight: 40, justifyContent: "center" },
  savedExpressionPracticeButtonHidden: { display: "none" },
  savedExpressionPracticeButtonText: {
    ...type.label,
    fontSize: 13,
    color: colors.ink,
    fontFamily: fontFamilyFor("700"),
    textDecorationLine: "underline"
  },
  savedExpressionHistoryButton: {
    alignSelf: "flex-start",
    minHeight: minTouch - 8,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.lg
  },
  savedExpressionHistoryButtonDisabled: { borderColor: colors.disabled, backgroundColor: colors.ground },
  savedExpressionHistoryButtonText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  savedExpressionHistoryButtonTextDisabled: { color: colors.inkMute },
  savedExpressionPrompt: {
    ...type.caption,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSoft,
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    overflow: "hidden"
  },
  savedExpressionDate: { ...type.caption, fontSize: 12, color: colors.inkMute },

  // 월 달력 창
  calendarModalOverlay: { flex: 1, backgroundColor: colors.scrim },
  calendarModalBackdrop: { ...StyleSheet.absoluteFillObject },
  calendarModalFrame: { flex: 1, justifyContent: "center", paddingHorizontal: space.lg },
  calendarModalCard: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    gap: space.md,
    ...panelShadow
  },
  calendarModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm
  },
  calendarMonthNavRow: { flexDirection: "row", alignItems: "center", gap: space.xs, flexShrink: 1 },
  calendarMonthNavButton: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  calendarMonthNavButtonDisabled: { borderColor: colors.disabled },
  calendarModalTitle: {
    ...type.title,
    fontSize: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink,
    minWidth: 92,
    textAlign: "center"
  },
  calendarWeekHeader: { flexDirection: "row" },
  calendarWeekLabel: {
    ...type.caption,
    flex: 1,
    textAlign: "center",
    color: colors.inkMute,
    fontFamily: fontFamilyFor("700")
  },
  calendarGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: space.xs },
  calendarCellWrap: { width: `${100 / 7}%`, alignItems: "center" },
  calendarCell: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center"
  },
  // 기록 있는 날 = 도장이 찍힌 칸(도장 칸 줄의 찍힌 칸과 같은 잉크)
  calendarCellHasRecords: { backgroundColor: colors.stamp, borderColor: colors.stamp },
  // 고른 날은 진갈색 테두리를 한 겹 더 둘러 표시한다
  calendarCellSelected: { borderColor: colors.line, borderWidth: 3 },
  calendarCellOutside: { opacity: 0.4 },
  calendarCellText: { ...type.label, color: colors.inkMute },
  calendarCellTextHasRecords: { color: colors.panel, fontFamily: fontFamilyFor("800") },
  calendarCellTextSelected: { color: colors.panel, fontFamily: fontFamilyFor("800") },
  calendarCellTextOutside: { color: colors.stampEmpty },
  calendarFooterMeta: { ...type.caption, color: colors.inkMute, textAlign: "center" }
});

const detailStyles = StyleSheet.create({
  // 기록 상세 창
  modalSafeArea: { flex: 1, backgroundColor: colors.ground },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  modalHeaderCopy: { flex: 1 },
  modalTitle: { ...type.title, fontSize: 18, lineHeight: 24, color: colors.ink },
  modalContent: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.xxl },
  sessionDetailStack: { gap: space.lg },
  promptCard: { gap: space.sm },
  promptQuestionEn: { ...type.question, color: colors.ink },
  promptQuestionKo: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  detailHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.md
  },
  detailTitle: { ...type.title, color: colors.ink },
  detailMeta: { ...type.caption, color: colors.inkMute },
  attemptStack: { gap: space.xl },
  attemptCard: { gap: space.md },
  attemptHeader: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  attemptHeaderCopy: { flex: 1, gap: 2 },
  attemptChipRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  attemptTypeChipText: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("800") },
  latestChip: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 2
  },
  latestChipText: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkSoft, fontFamily: fontFamilyFor("700") },
  attemptMeta: { ...type.caption, color: colors.inkMute },
  attemptAnswerBlock: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  attemptAnswer: { ...type.body, color: colors.ink },
  resumeSessionButton: { flex: 1 }
});

export const styles = {
  ...baseStyles,
  ...listStyles,
  ...detailStyles
};
