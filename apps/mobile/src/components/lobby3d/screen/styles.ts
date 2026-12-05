import { StyleSheet } from "react-native";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, minTouch, type } from "@/theme/loop-card";
import { NPC_NAME_CHIP_OVERHANG } from "@/lib/lobby3d/npc-bubble-layout";
import { PRODUCT_LABEL_WIDTH, LINE, BUBBLE_WIDTH, ACCENT, TRAY_ACTION_SIZE, HUD_COLUMN_RIGHT, HUD_COLUMN_GAP, BALANCE_LEFT } from "./constants";

export const styles = StyleSheet.create({
  productLabel: {
    position: "absolute",
    left: 0,
    top: 0,
    width: PRODUCT_LABEL_WIDTH,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255, 252, 247, 0.95)",
    borderWidth: 1,
    borderColor: "#E6D7C7",
    alignItems: "center"
  },
  productLabelText: {
    fontSize: 13,
    fontFamily: fontFamilyFor("700"),
    color: "#3B2A1E",
    textAlign: "center"
  },
  root: { flex: 1, backgroundColor: "#000000" },
  preparing: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#000000" },
  preparingText: { fontSize: 14, fontFamily: fontFamilyFor("600"), color: "#FFFFFF" },
  retryScene: { paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 10 },
  returningWrap: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  returning: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: "rgba(43, 24, 16, 0.72)"
  },
  returningText: { fontSize: 14, fontFamily: fontFamilyFor("600"), color: "#FFFFFF" },
  bubbleMotion: { alignItems: "center" },
  bubbleWrap: { position: "absolute", left: 0, top: 0, width: BUBBLE_WIDTH, alignItems: "center" },
  bubble: {
    maxWidth: BUBBLE_WIDTH,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    gap: 6
  },
  bubbleText: { fontSize: 13, lineHeight: 18, fontFamily: fontFamilyFor("500"), color: "#2B1810", textAlign: "center" },
  bubbleSub: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("500"), color: "#6B4C36", textAlign: "center" },
  // NPC 말풍선: 이름 칩이 위 테두리에 걸치도록 위쪽을 비워 둔다(이 높이도 재어서 화면 위 안전 영역 계산에 들어간다)
  npcBubbleMotion: { paddingTop: NPC_NAME_CHIP_OVERHANG },
  npcBubbleHolder: { maxWidth: BUBBLE_WIDTH, alignItems: "center" },
  npcChip: {
    position: "absolute",
    top: -NPC_NAME_CHIP_OVERHANG,
    left: 8,
    maxWidth: "80%",
    minHeight: 22,
    justifyContent: "center",
    paddingHorizontal: 9,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: LINE,
    transform: [{ rotate: "-3deg" }]
  },
  npcChipText: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("800"), color: colors.onAccent },
  // 번역 버튼: 말풍선 오른쪽 아래의 작은 둥근 칩(가 ↔ A)
  npcTranslate: {
    alignSelf: "flex-end",
    marginTop: 3,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFF1DC",
    alignItems: "center",
    justifyContent: "center"
  },
  npcTranslatePressed: { opacity: 0.6, transform: [{ scale: 0.92 }] },
  npcTranslateText: { fontSize: 12, lineHeight: 15, fontFamily: fontFamilyFor("800"), color: "#2B1810" },
  npcName: { fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("800"), color: ACCENT, textAlign: "center" },
  // 라룹이 말풍선(MascotBubble)처럼 모서리를 조금 더 둥글게 둔다
  petBubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  petBubbleTail: { marginTop: -6 },
  // 라룹이 대화(2인 확대 구도) 중 말풍선 오른쪽 위 닫기 칩(번역 칩과 같은 모양). Android는 부모 밖 누르기를 받지 않아 말풍선 안에 둔다
  petClose: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFF1DC",
    alignItems: "center",
    justifyContent: "center"
  },
  petCloseText: { fontSize: 12, lineHeight: 15, fontFamily: fontFamilyFor("800"), color: "#2B1810" },
  // 말풍선 주 버튼: "질문에 답하기" 화면의 주 버튼(PillButton primary)과 같은 모양(주황 바탕, 진갈색 2px 테두리, 완전 알약, 흰 굵은 글자).
  // 말풍선 폭(196) 안에서 균형이 맞게 높이는 46, 글자는 15로 둔다. 누르면 살짝 작아지고 짙어진다
  bubbleButton: {
    minHeight: 46,
    minWidth: 104,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center"
  },
  bubbleButtonPressed: { backgroundColor: colors.accentInk, transform: [{ scale: 0.96 }] },
  bubbleButtonText: { color: colors.onAccent, fontSize: 15, lineHeight: 20, fontFamily: fontFamilyFor("800") },
  bubbleTail: {
    width: 10,
    height: 10,
    marginTop: -6,
    backgroundColor: "#FFFFFF",
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: LINE,
    transform: [{ rotate: "45deg" }]
  },
  header: { position: "absolute", left: 12, right: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  // 연속 칩 바로 밑 왼쪽의 작은 룹 알약(머리 줄 안에서 칩 높이 아래에 붙는다. top은 칩 높이에 따라 화면이 준다)
  balanceSlot: { position: "absolute", left: BALANCE_LEFT, alignItems: "flex-start" },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  editGuide: {
    flexShrink: 1,
    minHeight: 40,
    marginRight: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "rgba(43,24,16,0.82)",
    justifyContent: "center"
  },
  editGuideText: { color: "#FFFFFF", fontSize: 13, fontFamily: fontFamilyFor("600") },
  trayActionSlot: { width: TRAY_ACTION_SIZE, height: TRAY_ACTION_SIZE },
  trayAction: {
    width: TRAY_ACTION_SIZE,
    height: TRAY_ACTION_SIZE,
    borderRadius: TRAY_ACTION_SIZE / 2,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center"
  },
  rotateText: { fontSize: 26, color: LINE, fontFamily: fontFamilyFor("700") },
  storeText: { fontSize: 24, fontFamily: fontFamilyFor("500") },
  // 꾸미기 위 줄 버튼(취소·처음 배치로·완료)
  editTopButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF"
  },
  editGuideRow: { position: "absolute", left: 12, right: 12, alignItems: "flex-start" },
  // 화면 아래·좌우 끝에 붙으므로 테두리와 둥근 모서리는 위쪽에만 둔다(아래 안전 영역은 화면이 안쪽 여백으로 비운다)
  storageTray: {
    paddingTop: 12,
    paddingHorizontal: 12,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    gap: 10
  },
  tile: { width: 76, alignItems: "center", gap: 4 },
  tileBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFF7EE",
    alignItems: "center",
    justifyContent: "center"
  },
  tileImage: { width: 56, height: 56 },
  tileInitial: { fontSize: 22, fontFamily: fontFamilyFor("800"), color: "#A64B00" },
  tileName: { fontSize: 12, fontFamily: fontFamilyFor("700"), color: "#2B1810", textAlign: "center" },
  storageTitle: { fontSize: 16, fontFamily: fontFamilyFor("700"), color: "#2B1810" },
  storageEmpty: { fontSize: 14, color: "#7A5A48", paddingVertical: 8, fontFamily: fontFamilyFor("500") },
  storageList: { gap: 10 },
  editDone: { backgroundColor: ACCENT },
  editButtonBusy: { opacity: 0.45 },
  editButtonText: { fontSize: 14, fontFamily: fontFamilyFor("700"), color: "#2B1810", textAlign: "center" },
  editDoneText: { color: "#FFFFFF" },
  villageGuidePosition: { position: "absolute", left: 16, right: 16 },
  villageGuide: {
    minHeight: minTouch, padding: 12,
    flexDirection: "row", alignItems: "center", gap: 12,
    borderWidth: 2, borderColor: colors.line, borderRadius: 18, backgroundColor: colors.panel
  },
  villageGuideText: { ...type.body, flex: 1, color: colors.ink },
  villageGuideClose: { ...type.button, color: colors.ink },
  cartPosition: { position: "absolute", left: 12 },
  // 연속 칩 오른쪽 옆. top·left·width는 화면이 칩 폭에 맞춰 준다
  envPillPosition: { position: "absolute", zIndex: 5 },
  devTimePosition: { position: "absolute", left: 12, zIndex: 5 },
  envPillWrap: { flexShrink: 1 },
  cartChip: {
    minHeight: minTouch,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    justifyContent: "center"
  },
  chipText: { color: colors.ink, fontSize: 13, fontFamily: fontFamilyFor("700") },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "rgba(255,255,255,0.94)",
    alignItems: "center",
    justifyContent: "center"
  },
  iconText: { fontSize: 22, color: LINE, fontFamily: fontFamilyFor("700") },
  popover: {
    position: "absolute",
    right: 12,
    width: 250,
    padding: 14,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "#FFFFFF",
    gap: 6
  },
  popTitle: { fontSize: 15, fontFamily: fontFamilyFor("700"), color: "#2B1810" },
  popValue: { fontSize: 13, color: "#5B6472", fontFamily: fontFamilyFor("500") },
  smallMuted: { fontSize: 12, color: "#5B6472", fontFamily: fontFamilyFor("500") },
  row: { flexDirection: "row", gap: 8 },
  rowWrap: { flexWrap: "wrap" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  popButton: { flex: 1, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  popGhost: { borderWidth: 1.5, borderColor: "#D3DAE3", backgroundColor: "#F7F9FB" },
  popGhostText: { fontSize: 14, color: "#2B1810", fontFamily: fontFamilyFor("500") },
  popSolid: { backgroundColor: ACCENT },
  popSolidText: { fontSize: 14, color: "#FFFFFF", fontFamily: fontFamilyFor("700") },
  fps: {
    position: "absolute",
    left: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(43,24,16,0.7)"
  },
  fpsText: { color: "#FFFFFF", fontSize: 11, fontFamily: fontFamilyFor("600") },
  toast: {
    position: "absolute",
    alignSelf: "center",
    maxWidth: 320,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(43,24,16,0.88)"
  },
  purchasedImage: { alignSelf: "center" },
  toastText: { color: "#FFFFFF", fontSize: 14, textAlign: "center", fontFamily: fontFamilyFor("500") },
  bottom: { position: "absolute", left: 12, right: 12, gap: 8 },
  bottomEdit: { position: "absolute", left: 0, right: 0, bottom: 0, gap: 8 },
  panel: {
    padding: 12,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: LINE,
    backgroundColor: "rgba(255,255,255,0.96)",
    gap: 2
  },
  actionGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 6 },
  actionButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#D3C2B1",
    backgroundColor: "#FFF6E6",
    justifyContent: "center"
  },
  actionText: { fontSize: 13, color: "#2B1810", fontFamily: fontFamilyFor("500") },
  panelLabel: { fontSize: 12.5, color: "#4A5260", marginTop: 4, fontFamily: fontFamilyFor("500") },
  stepButton: {
    minHeight: 36,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#D3DAE3",
    justifyContent: "center"
  },
  stepButtonOn: { borderColor: ACCENT, backgroundColor: "#FFF0E0" },
  stepText: { fontSize: 13, color: "#2B1810", fontFamily: fontFamilyFor("500") },
  clockButton: { alignSelf: "flex-start", marginTop: 6 },
  stepTextOn: { fontFamily: fontFamilyFor("700"), color: "#A64B00" },
  panelToggle: {
    alignSelf: "flex-start",
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: "rgba(43,24,16,0.75)",
    justifyContent: "center"
  },
  panelToggleText: { color: "#FFFFFF", fontSize: 13, fontFamily: fontFamilyFor("600") },
  signs: { marginHorizontal: -12 },
  hudColumn: { position: "absolute", right: HUD_COLUMN_RIGHT, alignItems: "center", gap: HUD_COLUMN_GAP },
  hudSlider: { paddingHorizontal: 10, paddingBottom: 6, gap: 2 },
  hudResetText: { ...type.caption, fontSize: 12, lineHeight: 16, fontFamily: fontFamilyFor("700"), color: "#2B1810", textDecorationLine: "underline" }
});

