import { StyleSheet } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";

export const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F7F2EB"
  },
  screen: {
    flex: 1
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 64,
    gap: 18
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  headerBackButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center"
  },
  headerBackIcon: {
    fontSize: 28,
    lineHeight: 28,
    fontFamily: fontFamilyFor("700"),
    color: "#4A4033"
  },
  headerBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#FFF4E3",
    borderWidth: 1,
    borderColor: "#E7D0B2"
  },
  headerBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("900"),
    color: "#A76A18",
    letterSpacing: 0.8
  },
  heroCard: {
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingVertical: 22,
    backgroundColor: "#FFFEFC",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 10
  },
  heroEyebrow: {
    fontSize: 13,
    fontFamily: fontFamilyFor("900"),
    letterSpacing: 1.4,
    color: "#B27323"
  },
  heroTitle: {
    fontSize: 24,
    lineHeight: 32,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  heroBody: {
    fontSize: 15,
    lineHeight: 22,
    color: "#6C5C4B",
    fontFamily: fontFamilyFor("500")
  },
  sectionCard: {
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingVertical: 22,
    backgroundColor: "#FFFEFC",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 14
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12
  },
  sectionHeaderCopy: {
    flex: 1,
    gap: 4
  },
  sectionEyebrow: {
    fontSize: 13,
    fontFamily: fontFamilyFor("900"),
    letterSpacing: 1.3,
    color: "#B27323"
  },
  sectionTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  secondaryButton: {
    alignSelf: "flex-start",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FFF7EC",
    borderWidth: 1,
    borderColor: "#E4D6C5"
  },
  secondaryButtonText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  filterWrap: {
    gap: 10
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  chipSplitRow: {
    gap: 8
  },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#E3D3BF",
    backgroundColor: "#FFF8F1"
  },
  filterChipActive: {
    backgroundColor: "#F5A33B",
    borderColor: "#F5A33B"
  },
  filterChipText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  filterChipTextActive: {
    color: "#232128"
  },
  optionChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#E4D6C5",
    backgroundColor: "#FFF8F1"
  },
  optionChipActive: {
    backgroundColor: "#FFE2B1",
    borderColor: "#F0B86A"
  },
  optionChipText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  optionChipTextActive: {
    color: "#5A3C15"
  },
  rangeText: {
    fontSize: 13,
    lineHeight: 18,
    color: "#8B7865",
    fontFamily: fontFamilyFor("500")
  },
  messageWrap: {
    gap: 6
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#7B682F",
    fontFamily: fontFamilyFor("500")
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#B34A2B",
    fontFamily: fontFamilyFor("500")
  },
  inlineLoading: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center"
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  metricCard: {
    width: "47%",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#FBF5EE",
    borderWidth: 1,
    borderColor: "#E8DACC",
    gap: 6
  },
  metricLabel: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: "#7B684F"
  },
  metricValue: {
    fontSize: 24,
    lineHeight: 28,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  metricRate: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fontFamilyFor("800"),
    color: "#8C6A34"
  },
  metricList: {
    gap: 12
  },
  metricItemCard: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 18,
    backgroundColor: "#FFFDF9",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 10
  },
  metricItemTopRow: {
    gap: 10
  },
  metricItemBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  slotBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#FFE7C2"
  },
  slotBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("900"),
    color: "#8C5C16"
  },
  difficultyBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#F3ECE2"
  },
  difficultyBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("900"),
    color: "#6C5B49"
  },
  metricItemReason: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fontFamilyFor("800"),
    color: "#8C6A34"
  },
  metricItemTopic: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  metricItemQuestion: {
    fontSize: 20,
    lineHeight: 28,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  metricRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10
  },
  metricRowLabel: {
    fontSize: 13,
    lineHeight: 18,
    color: "#5F5142",
    fontFamily: fontFamilyFor("500")
  },
  metricRowSecondary: {
    fontSize: 13,
    lineHeight: 18,
    color: "#8B7865",
    fontFamily: fontFamilyFor("500")
  },
  editorCard: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 18,
    backgroundColor: "#FFFDF9",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 14
  },
  editorTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  fieldGroup: {
    gap: 8
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: "#3D3226"
  },
  fieldHelper: {
    fontSize: 12,
    lineHeight: 18,
    color: "#8B7865",
    fontFamily: fontFamilyFor("500")
  },
  input: {
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: "#E6D7C5",
    fontSize: 16,
    color: "#2A2520",
    fontFamily: fontFamilyFor("500")
  },
  textarea: {
    minHeight: 108
  },
  textareaSmall: {
    minHeight: 86
  },
  textareaTall: {
    minHeight: 132
  },
  advancedPanel: {
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#FBF5EE",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 12
  },
  advancedTitle: {
    fontSize: 16,
    fontFamily: fontFamilyFor("900"),
    color: "#8A6431"
  },
  editorActions: {
    flexDirection: "row",
    gap: 10
  },
  primaryButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    paddingVertical: 15,
    backgroundColor: "#F5A33B"
  },
  primaryButtonText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  ghostButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    paddingVertical: 15,
    backgroundColor: "#FFF8F1",
    borderWidth: 1,
    borderColor: "#E3D3BF"
  },
  ghostButtonText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  disabledButton: {
    opacity: 0.72
  },
  promptList: {
    gap: 12
  },
  promptCard: {
    borderRadius: 24,
    backgroundColor: "#FFFDF9",
    borderWidth: 1,
    borderColor: "#E8DACB",
    overflow: "hidden"
  },
  promptCardHeader: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 10
  },
  promptCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  promptBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8
  },
  promptStateBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6
  },
  promptStateBadgeActive: {
    backgroundColor: "#EAF7EC"
  },
  promptStateBadgeInactive: {
    backgroundColor: "#F4ECE7"
  },
  promptStateBadgeText: {
    fontSize: 12,
    fontFamily: fontFamilyFor("900")
  },
  promptStateBadgeTextActive: {
    color: "#2E7D47"
  },
  promptStateBadgeTextInactive: {
    color: "#8A7464"
  },
  promptExpandText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("800"),
    color: "#8B7865"
  },
  promptTopic: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: "#7A6244"
  },
  promptQuestion: {
    fontSize: 22,
    lineHeight: 30,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  promptMeta: {
    fontSize: 13,
    lineHeight: 19,
    color: "#8B7865",
    fontFamily: fontFamilyFor("500")
  },
  promptEditorBody: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 14,
    borderTopWidth: 1,
    borderTopColor: "#F0E4D8"
  },
  hintSection: {
    gap: 12
  },
  hintSectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  hintCard: {
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#FBF5EE",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 12
  },
  hintCardTitle: {
    fontSize: 15,
    fontFamily: fontFamilyFor("900"),
    color: "#8A6431"
  },
  newHintCard: {
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: "#FFF8F1",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 12
  },
  newHintTitle: {
    fontSize: 17,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  emptyCard: {
    borderRadius: 30,
    paddingHorizontal: 22,
    paddingVertical: 24,
    backgroundColor: "#FFFEFC",
    borderWidth: 1,
    borderColor: "#E8DACB",
    gap: 12
  },
  emptyTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  emptyBody: {
    fontSize: 15,
    lineHeight: 22,
    color: "#6C5C4B",
    fontFamily: fontFamilyFor("500")
  },
  emptyButton: {
    alignSelf: "flex-start",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: "#F5A33B"
  },
  emptyButtonText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("900"),
    color: "#232128"
  },
  emptyInnerCard: {
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 18,
    backgroundColor: "#FBF5EE",
    borderWidth: 1,
    borderColor: "#E8DACC"
  },
  emptyInnerText: {
    fontSize: 14,
    lineHeight: 20,
    color: "#7A6244",
    fontFamily: fontFamilyFor("500")
  }
});
