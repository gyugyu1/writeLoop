import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth } from "@/theme/loop-card";
import { StyleSheet } from "react-native";
import { MOBILE_NAV_BOTTOM_SPACING } from "@/components/mobile-nav-bar";

// Now in English 화면(src/app/now.tsx)과 그 조각·카드가 함께 쓰는 스타일.
export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.ground
  },
  screen: {
    flex: 1
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: MOBILE_NAV_BOTTOM_SPACING + 24,
    gap: 18
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center"
  },
  backButtonText: {
    fontSize: 28,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  headerTitle: {
    fontSize: 23,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  headerSpacer: {
    width: 42
  },
  composerCard: {
    position: "relative",
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 22,
    paddingTop: 26,
    paddingBottom: 0,
    gap: 18,
    overflow: "hidden",
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2
  },
  heroTitle: {
    fontSize: 29,
    lineHeight: 36,
    letterSpacing: -0.8,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  composerDivider: {
    height: 1,
    backgroundColor: colors.sunken
  },
  polishModeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 12
  },
  polishModeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4
  },
  polishModeLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  polishModeBody: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  polishCancelButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  polishCancelButtonText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  writeSection: {
    gap: 14
  },
  writeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  sectionLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  input: {
    minHeight: 230,
    borderWidth: 0,
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 82,
    fontSize: 21,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachTriggerDock: {
    position: "absolute",
    right: 14,
    bottom: 14,
    alignItems: "flex-end",
    justifyContent: "flex-end",
    minWidth: 54,
    minHeight: 54
  },
  coachTriggerDockWithBubble: {
    minWidth: 216
  },
  coachTriggerBubble: {
    position: "absolute",
    right: 44,
    bottom: 48,
    width: 166,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: "rgba(255, 253, 248, 0.98)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4
  },
  coachTriggerBubbleText: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachTriggerBubbleTail: {
    position: "absolute",
    right: 18,
    bottom: -7,
    width: 13,
    height: 13,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: "rgba(255, 253, 248, 0.98)",
    transform: [{ rotate: "45deg" }]
  },
  coachTriggerMascotFrame: {
    width: 54,
    height: 54,
    borderRadius: 999,
    overflow: "hidden",
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5
  },
  coachTriggerMascot: {
    width: "100%",
    height: "100%",
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "rgba(193, 118, 30, 0.72)",
    backgroundColor: "rgba(255, 255, 255, 0.96)"
  },
  statusText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: colors.added
  },
  primaryButton: {
    minHeight: 58,
    borderRadius: 999,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  primaryButtonText: {
    fontSize: 19,
    lineHeight: 23,
    fontFamily: fontFamilyFor("800"),
    color: colors.onAccent
  },
  buttonDisabled: {
    opacity: 0.55
  },
  instantCoachCard: {
    borderRadius: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 18,
    paddingVertical: 17,
    gap: 11,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2
  },
  instantCoachHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  instantCoachKicker: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  instantCoachOriginal: {
    borderRadius: 18,
    backgroundColor: colors.sunken,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  instantCoachTitle: {
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.2,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachBody: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  instantCoachSuggestionBox: {
    borderRadius: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 7
  },
  instantCoachLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachSuggestion: {
    fontSize: 17,
    lineHeight: 25,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachSuggestionTranslation: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  instantCoachSection: {
    gap: 6
  },
  instantCoachSectionLabel: {
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachSectionBody: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 15,
    lineHeight: 24,
    color: colors.inkSoft
  },
  instantCoachInstruction: {
    fontSize: 16,
    lineHeight: 25,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachExpression: {
    borderRadius: 18,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 4
  },
  instantCoachExpressionText: {
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachExpressionMeaning: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachExpressionExample: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  instantCoachError: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fontFamilyFor("800"),
    color: colors.removed
  },
  instantCoachActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  instantCoachRetryButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 13,
    paddingVertical: 8
  },
  instantCoachRetryButtonText: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachReviseButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: colors.accent,
    paddingHorizontal: 15,
    paddingVertical: 9
  },
  instantCoachReviseButtonText: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachKeepButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 13,
    paddingVertical: 8
  },
  instantCoachKeepButtonText: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  instantCoachAskButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 13,
    paddingVertical: 8
  },
  instantCoachAskButtonText: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionStack: {
    gap: 14
  },
  reflectionCard: {
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 20,
    paddingVertical: 22,
    gap: 14,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2
  },
  reflectionKicker: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  reflectionTitle: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.4,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionBody: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reflectionHighlight: {
    borderRadius: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 8
  },
  reflectionHighlightLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionSentenceList: {
    gap: 10
  },
  reflectionSentenceItem: {
    gap: 4
  },
  reflectionSentenceItemWithBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty,
    paddingTop: 10
  },
  reflectionAiCard: {
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 20,
    paddingVertical: 22,
    gap: 14,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2
  },
  reflectionAiHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  reflectionAiKicker: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  reflectionAiTitle: {
    fontSize: 22,
    lineHeight: 29,
    letterSpacing: -0.35,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionAiBody: {
    fontSize: 15,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reflectionFeedbackBox: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty,
    paddingTop: 13,
    gap: 9
  },
  reflectionHighlightItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8
  },
  reflectionHighlightBullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    overflow: "hidden",
    textAlign: "center",
    fontSize: 12,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink,
    backgroundColor: colors.highlight
  },
  reflectionHighlightItemText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reflectionPlainSection: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty,
    paddingTop: 13,
    gap: 6
  },
  reflectionInsightLabel: {
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionInsightText: {
    fontSize: 15,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reflectionNextActionExample: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionAiClosing: {
    fontSize: 14,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reflectionAiError: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fontFamilyFor("800"),
    color: colors.removed
  },
  reflectionExpressionList: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty,
    paddingTop: 13,
    gap: 9
  },
  reflectionExpressionTitle: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionExpressionCard: {
    borderRadius: 18,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 4
  },
  reflectionExpressionItemWithBorder: {
    marginTop: 2
  },
  reflectionExpressionHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10
  },
  reflectionExpressionText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionExpressionSaveButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  reflectionExpressionSaveButtonSaved: {
    backgroundColor: colors.accent,
    borderColor: colors.line
  },
  reflectionExpressionSaveText: {
    fontSize: 12,
    lineHeight: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionExpressionSaveTextSaved: {
    color: colors.ink
  },
  reflectionExpressionMeaning: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionExpressionExample: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  reflectionTime: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionEntryText: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reflectionButton: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  reflectionButtonText: {
    fontSize: 19,
    lineHeight: 21,
    fontFamily: fontFamilyFor("800"),
    color: colors.onAccent
  },
  reminderSummaryButton: {
    minHeight: 70,
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 14
  },
  reminderSummaryCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3
  },
  reminderSummaryTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reminderSummaryMeta: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reminderBadge: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center",
    minWidth: 54,
    paddingHorizontal: 11,
    paddingVertical: 6
  },
  reminderBadgeOn: {
    borderColor: colors.line,
    backgroundColor: colors.accent
  },
  reminderBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  reminderBadgeTextOn: {
    color: colors.ink
  },
  reminderMeta: {
    fontSize: 14,
    lineHeight: 19,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  intervalStepper: {
    gap: 8
  },
  intervalStepperLabel: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  intervalStepperControl: {
    width: "100%",
    minHeight: 52,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    gap: 8
  },
  intervalStepperButton: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  intervalStepperButtonText: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  intervalStepperValue: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  scheduleModeCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: "rgba(255, 253, 248, 0.68)",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12
  },
  scheduleModeHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between"
  },
  scheduleModeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4
  },
  scheduleModeTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  scheduleModeBody: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  scheduleModeOptions: {
    flexDirection: "row",
    gap: 8
  },
  scheduleModeOption: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10
  },
  scheduleModeOptionActive: {
    borderColor: colors.line,
    backgroundColor: colors.accent
  },
  scheduleModeOptionText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  scheduleModeOptionTextActive: {
    color: colors.ink
  },
  quietHoursCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: "rgba(255, 253, 248, 0.68)",
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12
  },
  quietHoursHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  quietHoursCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4
  },
  quietHoursTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  quietHoursBody: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  quietHoursToggle: {
    minWidth: 52,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10
  },
  quietHoursToggleActive: {
    borderColor: colors.line,
    backgroundColor: colors.accent
  },
  quietHoursToggleText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  quietHoursToggleTextActive: {
    color: colors.ink
  },
  quietHourStepperRow: {
    flexDirection: "row",
    gap: 10
  },
  quietHourStepper: {
    flex: 1,
    gap: 7
  },
  quietHourLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  quietHourControl: {
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    gap: 4
  },
  quietHourButton: {
    width: 28,
    height: 28,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  quietHourButtonText: {
    fontSize: 17,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  quietHourValue: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reminderPowerButton: {
    width: "100%",
    minHeight: 52,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  reminderPowerButtonOn: {
    borderColor: colors.line,
    backgroundColor: colors.accent
  },
  reminderPowerButtonText: {
    fontSize: 16,
    lineHeight: 21,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reminderPowerButtonTextOn: {
    color: colors.ink
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  secondaryButtonText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reminderSettingsOverlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: "flex-end"
  },
  reminderSettingsBackdrop: {
    ...StyleSheet.absoluteFillObject
  },
  reminderSettingsFrame: {
    justifyContent: "flex-end"
  },
  reminderSettingsCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    padding: 22,
    gap: 16,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8
  },
  reminderSettingsHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  reminderSettingsHeaderCopy: {
    flex: 1,
    gap: 4
  },
  reminderSettingsTitle: {
    fontSize: 25,
    lineHeight: 31,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink,
    letterSpacing: -0.5
  },
  reminderSettingsCloseButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 8,
    backgroundColor: colors.panel
  },
  reminderSettingsCloseText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  reminderSettingsBody: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  reminderSettingsActions: {
    gap: 10
  },
  listSection: {
    gap: 14
  },
  listHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  listHeaderCopy: {
    flex: 1,
    gap: 4
  },
  sectionTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  listMeta: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  calendarOpenButton: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center"
  },
  calendarOpenButtonText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  historyTabs: {
    flexDirection: "row",
    borderRadius: 999,
    backgroundColor: colors.panel,
    padding: 4,
    gap: 4
  },
  historyTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center"
  },
  historyTabActive: {
    backgroundColor: colors.accent
  },
  historyTabText: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  historyTabTextActive: {
    color: colors.ink
  },
  timelineList: {
    gap: 18
  },
  timelineGroup: {
    gap: 10
  },
  timelineGroupHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 2
  },
  timelineDateLabel: {
    flex: 1,
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  timelineCount: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  entryList: {
    gap: 10
  },
  entryCard: {
    borderRadius: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 8
  },
  entryTime: {
    fontSize: 22,
    lineHeight: 27,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  entryText: {
    fontSize: 18,
    lineHeight: 27,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  inputCounter: {
    position: "absolute",
    left: 22,
    bottom: 18,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  polishedComparison: {
    gap: 9
  },
  polishedKicker: {
    fontSize: 13,
    lineHeight: 17,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  polishedRow: {
    gap: 4
  },
  polishedAfterRow: {
    borderTopWidth: 1,
    borderTopColor: colors.stampEmpty,
    paddingTop: 9
  },
  polishedLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  polishedBeforeText: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.removed
  },
  polishedAfterText: {
    fontSize: 18,
    lineHeight: 27,
    fontFamily: fontFamilyFor("800"),
    color: colors.added
  },
  emptyListCard: {
    borderRadius: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 8
  },
  emptyListTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  emptyListBody: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  coachModalRoot: {
    flex: 1,
    backgroundColor: colors.ground
  },
  coachModalKeyboardFrame: {
    flex: 1
  },
  coachModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16
  },
  coachModalTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontFamily: fontFamilyFor("800"),
    letterSpacing: -1.2,
    color: colors.ink
  },
  // 홈 가이드 창·달력 창의 닫기와 같은 알약(터치 44)
  coachModalCloseButton: {
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 9
  },
  coachCloseText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachModalBody: {
    flex: 1,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    overflow: "hidden",
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8
  },
  coachModalScroll: {
    flex: 1
  },
  coachModalScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28
  },
  coachPanel: {
    gap: 14
  },
  coachPanelTitle: {
    fontSize: 20,
    lineHeight: 27,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachInput: {
    minHeight: 96,
    borderRadius: 20,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontFamily: fontFamilyFor("500"),
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink
  },
  coachQuickActionWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  coachQuickChip: {
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    paddingHorizontal: 12,
    paddingVertical: 9
  },
  coachQuickChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  coachPrimaryButton: {
    minHeight: 52,
    borderRadius: 18,
    backgroundColor: colors.highlight,
    alignItems: "center",
    justifyContent: "center"
  },
  coachPrimaryButtonText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachMetaText: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 20,
    color: colors.inkSoft
  },
  coachErrorText: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 21,
    color: colors.removed
  },
  coachResultStack: {
    gap: 12
  },
  coachReplyCard: {
    borderRadius: 20,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    padding: 16,
    gap: 8
  },
  coachReplyBadge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    backgroundColor: colors.panel,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachReplyText: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 15,
    lineHeight: 23,
    color: colors.ink
  },
  coachExpressionList: {
    gap: 10
  },
  coachExpressionCard: {
    borderRadius: 20,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line,
    padding: 16,
    gap: 8
  },
  coachExpressionText: {
    fontSize: 17,
    lineHeight: 24,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  coachExpressionMeaning: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 19,
    color: colors.inkSoft
  },
  coachExpressionTip: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft
  },
  coachExpressionExample: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 13,
    lineHeight: 20,
    color: colors.inkSoft
  },
  coachExpressionInsertButton: {
    marginTop: 4,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: colors.highlight,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    paddingVertical: 12
  },
  coachExpressionInsertButtonText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  calendarModalOverlay: {
    flex: 1,
    backgroundColor: colors.scrim
  },
  calendarModalBackdrop: {
    ...StyleSheet.absoluteFillObject
  },
  calendarModalFrame: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20
  },
  calendarModalCard: {
    borderRadius: 20,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    padding: 18,
    gap: 14,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8
  },
  calendarModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  monthButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center"
  },
  monthButtonText: {
    fontSize: 22,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  monthTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  calendarWeekHeader: {
    flexDirection: "row"
  },
  calendarWeekLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: 12,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkMute
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: 8
  },
  calendarCellWrap: {
    width: "14.285%",
    alignItems: "center"
  },
  calendarCell: {
    width: 38,
    height: 44,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    gap: 2
  },
  calendarCellOutside: {
    opacity: 0.45
  },
  calendarCellHasEntries: {
    backgroundColor: colors.highlight
  },
  calendarCellToday: {
    borderWidth: 1,
    borderColor: colors.stampEmpty
  },
  calendarCellSelected: {
    backgroundColor: colors.sunken
  },
  calendarCellText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  calendarCellTextOutside: {
    color: colors.inkMute
  },
  calendarCellTextHasEntries: {
    color: colors.ink
  },
  calendarCellTextToday: {
    color: colors.ink
  },
  calendarCellTextSelected: {
    color: colors.ink
  },
  calendarDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.accent
  },
  calendarFooterMeta: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  calendarCloseButton: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  calendarCloseButtonText: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  }
});
