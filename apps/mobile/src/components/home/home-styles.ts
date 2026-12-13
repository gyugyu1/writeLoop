import { fontFamilyFor } from "@/theme/fonts";
import { StyleSheet } from "react-native";
import { MOBILE_NAV_BOTTOM_SPACING } from "@/components/mobile-nav-bar";
import { colors, lineWidth, minTouch, panelShadow, radius, space, type } from "@/theme/loop-card";

// 홈 화면(src/app/index.tsx)과 그 화면 조각이 함께 쓰는 스타일.
// 모양은 쓰기·일기 도장 카드 화면과 같은 값(src/theme/loop-card.ts)만 쓴다: 크림 바탕, 진갈색 2px 선의 크림 판, 알약 버튼, 빨간 도장.
// 주황(accent)은 지금 할 일(추천 질문 칸, 주 버튼)에만 쓰고, 나머지는 진갈색 선과 잉크로 그린다.
// guide* 스타일은 내정보의 학습 가이드 창도 쓴다.

// 판: 크림 면에 진갈색 선, 바탕에서 살짝 뜬다
const panel = {
  backgroundColor: colors.panel,
  borderWidth: lineWidth,
  borderColor: colors.line,
  borderRadius: radius.panel,
  ...panelShadow
} as const;

// 판 위의 작은 알약 버튼(가이드 보기, 전체 보기, 해석 보기, 도착 칩). 터치 영역 48
const smallPill = {
  minHeight: minTouch,
  paddingHorizontal: space.md + 2,
  borderRadius: radius.pill,
  borderWidth: lineWidth,
  borderColor: colors.line,
  backgroundColor: colors.panel,
  alignItems: "center",
  justifyContent: "center"
} as const;

const monthButton = {
  width: minTouch,
  height: minTouch,
  borderRadius: radius.pill,
  borderWidth: lineWidth,
  borderColor: colors.line,
  backgroundColor: colors.panel,
  alignItems: "center",
  justifyContent: "center"
} as const;

export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.ground
  },
  screen: {
    flex: 1
  },
  homeScrollViewport: {
    flex: 1
  },
  homeLoadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: MOBILE_NAV_BOTTOM_SPACING + space.lg,
    gap: space.lg + 4
  },
  homeUtilityRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "flex-end",
    gap: space.sm
  },
  homeArrivalChips: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.xs
  },
  homeArrivalChip: {
    ...smallPill,
    flexDirection: "row",
    gap: space.xs,
    paddingHorizontal: space.sm,
    backgroundColor: colors.highlight
  },
  homeArrivalChipPressed: {
    opacity: 0.75
  },
  homeArrivalDot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.stamp
  },
  // 의견 보내기: 글자 없는 48×48 동그라미 아이콘 버튼(이름은 접근성 라벨로)
  feedbackEntryButton: {
    flexShrink: 0,
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  feedbackEntryButtonPressed: {
    backgroundColor: colors.highlight
  },
  feedbackEntryButtonText: {
    ...type.label,
    color: colors.ink
  },

  // 구역 머리: 빨간 도장 점 + 제목, 오른쪽에 작은 알약
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    minHeight: minTouch
  },
  sectionHeadingTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  sectionStamp: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.stamp,
    transform: [{ rotate: "-12deg" }]
  },
  sectionHeadingText: {
    flexShrink: 1,
    fontSize: 22,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  difficultySectionHeader: {
    gap: space.sm
  },

  // 지금 영어로
  nowEnglishSection: {
    gap: space.sm
  },
  nowEnglishHero: {
    ...panel,
    paddingHorizontal: space.lg,
    paddingVertical: space.lg + 2,
    gap: space.md
  },
  nowEnglishBody: {
    ...type.body,
    color: colors.inkSoft
  },
  nowEnglishStatsRow: {
    flexDirection: "row",
    gap: space.md
  },
  nowEnglishStatPill: {
    flex: 1,
    borderRadius: radius.field,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: 2
  },
  // 정적 통계: 테두리 없는 가라앉은 면(눌리지 않는다)
  nowEnglishStatStatic: {
    backgroundColor: colors.sunken
  },
  // 눌러서 여는 칸: 알약 버튼과 같은 2px 선 + 오른쪽 화살표 + 눌림 바탕
  nowEnglishStatAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  nowEnglishStatActionPressed: {
    backgroundColor: colors.highlight
  },
  nowEnglishStatCopy: {
    flex: 1,
    gap: 2
  },
  nowEnglishStatNumber: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  nowEnglishStatLabel: {
    ...type.caption,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  },
  nowEnglishActionRow: {
    flexDirection: "row",
    gap: space.md
  },
  actionButton: {
    flex: 1,
    paddingHorizontal: space.md
  },

  guideButton: smallPill,
  guideButtonText: {
    ...type.label,
    color: colors.ink
  },

  // 학습 일지 판
  statusPanel: {
    ...panel,
    padding: space.lg,
    gap: 0
  },
  statusPanelMain: {
    gap: space.lg
  },
  statusLead: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg
  },
  statusIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  statusMascotImage: {
    width: 72,
    height: 72,
    resizeMode: "contain"
  },
  statusCopy: {
    flex: 1,
    gap: space.sm
  },
  statusTopRow: {
    flexDirection: "row",
    alignItems: "center"
  },
  statusTitle: {
    ...type.guide,
    color: colors.ink
  },
  statusBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.xs + 2
  },
  statusBadge: {
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    backgroundColor: colors.highlight,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: space.sm + 2,
    paddingVertical: space.xs
  },
  statusBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamilyFor("700"),
    color: colors.ink
  },
  todayModeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm
  },
  todayMode: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs
  },
  todayModeDot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.stampEmpty
  },
  todayModeDotDone: {
    backgroundColor: colors.stamp,
    borderColor: colors.stamp
  },
  todayModeLabel: {
    ...type.caption,
    color: colors.inkSoft
  },
  statusMetaGroup: {
    gap: 2
  },
  statusMeta: {
    ...type.caption,
    color: colors.inkSoft
  },
  statusError: {
    ...type.caption,
    color: colors.removed
  },
  statusResumeSection: {
    marginTop: space.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: minTouch,
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.highlight,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  statusResumeSectionPressed: {
    opacity: 0.8
  },
  statusResumeCopy: {
    flex: 1,
    gap: 2
  },
  resumeActionText: {
    ...type.button,
    color: colors.accentInk
  },
  resumeMeta: {
    ...type.caption,
    color: colors.inkSoft
  },
  weekRowButton: {
    marginTop: space.lg
  },
  weekRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: space.xs + 2
  },
  // 요일 칸: 도장 칸처럼 동그랗다. 지난 칸은 비어 있고, 완료한 날은 빨간 도장, 오늘은 점선 테두리
  weekChip: {
    flex: 1,
    maxWidth: 44,
    aspectRatio: 1,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.paper,
    alignItems: "center",
    justifyContent: "center"
  },
  weekChipDone: {
    backgroundColor: colors.stamp,
    borderColor: colors.stamp,
    transform: [{ rotate: "-8deg" }]
  },
  weekChipToday: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.ink
  },
  weekChipText: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  },
  weekChipTextDone: {
    color: colors.panel,
    fontFamily: fontFamilyFor("800")
  },
  weekChipTextToday: {
    color: colors.ink,
    fontFamily: fontFamilyFor("800")
  },
  sectionDivider: {
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.sunken
  },

  // 영어일기
  homeDiarySection: {
    gap: space.sm
  },
  homeDiaryOverviewButton: smallPill,
  homeDiaryOverviewButtonText: {
    ...type.label,
    color: colors.ink
  },
  homeDiaryCalendarPanel: {
    ...panel,
    padding: space.lg,
    gap: space.md
  },

  // 오늘의 추천 질문
  featuredRecommendationSection: {
    gap: space.sm
  },
  featuredRecommendationHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md
  },
  featuredRecommendationLabel: {
    ...type.guide,
    color: colors.ink
  },
  featuredRecommendationDifficultyBadge: {
    borderRadius: radius.pill,
    borderWidth: 1.5,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 1
  },
  featuredRecommendationDifficultyText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800")
  },
  // 지금 할 질문 자리라 쓰기 칸처럼 주황 테두리
  featuredRecommendationCard: {
    borderRadius: radius.panel,
    borderWidth: 2.5,
    borderColor: colors.accent,
    backgroundColor: colors.paper,
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
    gap: space.sm,
    ...panelShadow
  },
  featuredRecommendationLoadingCard: {
    ...panel,
    minHeight: 140,
    alignItems: "center",
    justifyContent: "center"
  },
  featuredRecommendationFallbackCard: {
    ...panel,
    paddingHorizontal: space.lg,
    paddingVertical: space.lg
  },
  featuredRecommendationFallbackText: {
    ...type.body,
    color: colors.inkSoft
  },
  featuredRecommendationQuestion: {
    fontSize: 21,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  featuredRecommendationTranslation: {
    ...type.body,
    color: colors.inkMute
  },
  featuredRecommendationReason: {
    ...type.label,
    color: colors.inkSoft
  },
  featuredRecommendationFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    marginTop: space.xs
  },
  featuredRecommendationActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  featuredRecommendationMeta: {
    flex: 1,
    ...type.caption,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  },
  featuredRecommendationTranslationButton: {
    ...smallPill
  },
  featuredRecommendationTranslationButtonText: {
    ...type.label,
    color: colors.ink
  },

  // 난이도별 질문
  difficultyTutorialSection: {
    gap: space.md
  },
  difficultyChoiceTitle: {
    ...type.guide,
    color: colors.ink
  },
  stageSection: {
    flexGrow: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: space.md
  },
  difficultyCard: {
    ...panel,
    width: "48.5%",
    minHeight: 148,
    paddingHorizontal: space.md,
    paddingVertical: space.lg,
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm
  },
  cardTitle: {
    ...type.mission,
    color: colors.ink
  },
  cardDescription: {
    ...type.caption,
    textAlign: "center",
    color: colors.inkSoft
  },

  // 월 달력 창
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
    paddingHorizontal: space.lg,
    paddingVertical: space.xl
  },
  calendarModalCard: {
    ...panel,
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
    gap: space.md
  },
  calendarModalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: space.md
  },
  calendarModalHeaderCopy: {
    flex: 1,
    gap: space.xs
  },
  calendarMonthNavRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  calendarMonthNavButton: {
    ...monthButton,
    width: 44,
    height: 44
  },
  calendarMonthNavButtonDisabled: {
    borderColor: colors.disabled
  },
  calendarMonthNavButtonText: {
    fontSize: 18,
    lineHeight: 22,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  calendarMonthNavButtonTextDisabled: {
    color: colors.disabled
  },
  calendarModalTitle: {
    flex: 1,
    ...type.guide,
    textAlign: "center",
    color: colors.ink
  },
  calendarModalSubtitle: {
    ...type.caption,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkSoft
  },
  calendarModalCloseButton: smallPill,
  calendarModalCloseText: {
    ...type.label,
    color: colors.ink
  },
  calendarLoadingRow: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: space.xs
  },
  calendarErrorText: {
    ...type.caption,
    color: colors.removed
  },
  calendarWeekHeader: {
    flexDirection: "row"
  },
  calendarWeekLabel: {
    flex: 1,
    textAlign: "center",
    ...type.caption,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  },
  calendarGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: space.xs
  },
  calendarCellWrap: {
    width: "14.285%",
    alignItems: "center"
  },
  calendarCell: {
    width: 38,
    height: 42,
    borderRadius: 18,
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    position: "relative"
  },
  calendarCellOutside: {
    opacity: 0.4
  },
  calendarCellDiaryOnly: {
    backgroundColor: "transparent"
  },
  calendarCellCompleted: {
    backgroundColor: "transparent"
  },
  // 오늘: 진갈색 점선(도장 달력과 같다)
  calendarCellToday: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.ink
  },
  calendarCellText: {
    ...type.label,
    fontSize: 15,
    color: colors.ink
  },
  calendarCellTextOutside: {
    color: colors.inkMute
  },
  calendarCellTextCompleted: {
    color: colors.ink
  },
  calendarCellTextDiaryOnly: {
    color: colors.ink
  },
  calendarCellTextToday: {
    color: colors.ink,
    fontFamily: fontFamilyFor("800")
  },
  calendarActivityMarkers: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 3,
    flexDirection: "row",
    justifyContent: "center",
    gap: 3
  },
  calendarActivityDotSlot: {
    width: 8,
    height: 8,
    alignItems: "center",
    justifyContent: "center"
  },
  calendarActivityDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    borderWidth: 0
  },
  calendarActivityDotWriting: {
    backgroundColor: colors.stamp
  },
  calendarActivityDotDiary: {
    backgroundColor: colors.added
  },
  calendarActivityDotNow: {
    backgroundColor: "#2F74C0"
  },
  calendarActivityLegend: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: space.md + 2,
    marginTop: space.xs,
    marginBottom: space.sm
  },
  calendarActivityLegendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs + 2
  },
  calendarActivityLegendText: {
    ...type.caption,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  calendarFooterMeta: {
    ...type.caption,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft,
    textAlign: "center"
  },
  // 학습 가이드 창(홈 가이드 보기, 내정보 학습 가이드가 함께 쓴다): 크림 바탕에 진갈색 선의 판
  guideModalRoot: {
    flex: 1,
    backgroundColor: colors.ground
  },
  guideModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md
  },
  guideModalHeaderText: {
    flex: 1
  },
  guideModalTitle: {
    fontSize: 24,
    lineHeight: 32,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  guideModalCloseButton: smallPill,
  guideModalCloseText: {
    ...type.label,
    color: colors.ink
  },
  guideModalScroll: {
    flex: 1,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    borderWidth: lineWidth,
    borderBottomWidth: 0,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  guideModalScrollContent: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg + 4,
    paddingBottom: space.xl + 4,
    gap: space.lg
  },
  guideLeadText: {
    ...type.guide,
    color: colors.ink
  },
  guideStepList: {
    gap: space.md
  },
  // 판(guideModalScroll) 안의 묶음이라 선 없이 가라앉은 면으로 나눈다(판 안에 판을 넣지 않는다)
  guideStepCard: {
    flexDirection: "row",
    gap: space.md + 2,
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    padding: space.lg
  },
  guideStepIndex: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.stamp,
    transform: [{ rotate: "-8deg" }]
  },
  guideStepIndexText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.panel
  },
  guideStepCopy: {
    flex: 1,
    gap: space.xs + 2
  },
  guideStepTitle: {
    ...type.guide,
    color: colors.ink
  },
  guideStepBody: {
    ...type.body,
    fontSize: 15,
    lineHeight: 23,
    color: colors.inkSoft
  },
  guideTipCard: {
    borderRadius: radius.field,
    backgroundColor: colors.highlight,
    padding: space.lg + 2,
    gap: space.sm
  },
  guideTipTitle: {
    ...type.guide,
    color: colors.ink
  },
  guideTipBody: {
    ...type.body,
    fontSize: 15,
    lineHeight: 23,
    color: colors.inkSoft
  }
});
