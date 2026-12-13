import { useEffect, useState } from "react";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, Text, View } from "react-native";
import { animateLayoutChange } from "@/components/loop-card/card-motion";
import type { DiaryCorrectionPoint, DiaryFeedback } from "@/lib/types";
import { CONTROL_MAX_FONT_SCALE, colors, minTouch, space } from "@/theme/loop-card";
import { trimText } from "./diary-entry-helpers";
import { styles } from "./diary-entry-styles";
import {
  DiaryFixPoints,
  DiaryRewriteIdeas,
  getDiaryFeedbackKey,
  getDiaryFixPoints,
  getDiaryMissionText,
  getDiaryRewriteIdeas
} from "./diary-feedback-details";

const REFERENCE_MAX_HEIGHT = 160;
// 키보드 위에 남은 높이에서 헤더와 편집 영역을 먼저 확보한다.
const EDITOR_RESERVE = 168;

export function DiaryRewriteReference({
  feedback,
  availableHeight,
  isKeyboardOpen,
  onRevealFixPoint
}: {
  feedback: DiaryFeedback;
  availableHeight: number | null;
  isKeyboardOpen: boolean;
  onRevealFixPoint?: (point: DiaryCorrectionPoint) => void;
}) {
  // 키보드가 열리면 입력칸을 넓히려고 자동으로 접는다. 사용자가 직접 접은 것은 키보드가 내려가도 접힌 채 둔다.
  const [keyboardOpen, setKeyboardOpen] = useState(isKeyboardOpen);
  const [openedWithKeyboard, setOpenedWithKeyboard] = useState(false);
  const [userCollapsed, setUserCollapsed] = useState(false);
  const isOpen = !userCollapsed && (!keyboardOpen || openedWithKeyboard);
  // 접힘이 바뀌는 그리기보다 먼저 애니메이션을 걸어야 해서 키보드 상태를 한 번 옮겨 담는다.
  useEffect(() => {
    if (isKeyboardOpen === keyboardOpen) return;
    animateLayoutChange();
    setKeyboardOpen(isKeyboardOpen);
    setOpenedWithKeyboard(false);
  }, [isKeyboardOpen, keyboardOpen]);
  const open = () => {
    animateLayoutChange();
    setUserCollapsed(false);
    setOpenedWithKeyboard(keyboardOpen);
  };
  const collapse = () => {
    animateLayoutChange();
    setUserCollapsed(true);
  };
  const [selectedTab, setSelectedTab] = useState<"mission" | "fixes">("mission");
  const missionText = getDiaryMissionText(feedback);
  const starter = trimText(feedback.nextDiaryMission?.starterEn);
  const ideas = getDiaryRewriteIdeas(feedback);
  const fixPoints = getDiaryFixPoints(feedback);
  const hasMission = Boolean(missionText || starter || ideas.length);
  const hasFixes = fixPoints.length > 0;
  if (!hasMission && !hasFixes) return null;

  const activeTab = hasMission && (!hasFixes || selectedTab === "mission") ? "mission" : "fixes";
  const fixesLabel = `고칠 곳 (${fixPoints.length})`;
  const collapsedTitle = hasMission && hasFixes ? `미션·${fixesLabel} 참고하기` :
    hasMission ? "미션·아이디어 참고하기" : `${fixesLabel} 참고하기`;
  const maxHeight = availableHeight === null ? REFERENCE_MAX_HEIGHT : Math.min(
    REFERENCE_MAX_HEIGHT,
    Math.max(space.xl, availableHeight - EDITOR_RESERVE - minTouch - space.sm)
  );

  return (
    <View style={styles.referencePanel} testID="diary-rewrite-reference">
      {isOpen ? (
        <View style={styles.referenceHeader}>
          {hasMission && hasFixes ? (
            <View style={styles.referenceTabs} accessibilityRole="tablist">
              {([{ id: "mission", label: "미션·아이디어" }, { id: "fixes", label: fixesLabel }] as const)
                .map(({ id, label }) => {
                  const selected = activeTab === id;
                  return (
                    <Pressable
                      key={id}
                      accessibilityRole="tab"
                      accessibilityState={{ selected }}
                      onPress={() => setSelectedTab(id)}
                      style={[styles.referenceTab, selected && styles.referenceTabSelected]}
                    >
                      <Text
                        maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                        style={[styles.referenceTabText, selected && styles.referenceTabTextSelected]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>
          ) : (
            <Text accessibilityRole="header" style={styles.referenceTitle}>
              {hasMission ? "미션·아이디어" : fixesLabel}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="참고 패널 접기"
            accessibilityState={{ expanded: true }}
            onPress={collapse}
            style={({ pressed }) => [styles.referenceCollapse, pressed && styles.pressed]}
          >
            <SymbolView
              name={{ ios: "chevron.up", android: "expand_less", web: "expand_less" }}
              size={20}
              weight="semibold"
              tintColor={colors.inkSoft}
            />
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${collapsedTitle} 펼치기`}
          accessibilityState={{ expanded: false }}
          onPress={open}
          style={({ pressed }) => [styles.referenceHeader, pressed && styles.pressed]}
        >
          <Text numberOfLines={1} style={styles.referenceTitle}>{collapsedTitle}</Text>
          <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.referenceExpandText}>펼치기</Text>
        </Pressable>
      )}

      {isOpen ? (
        <ScrollView
          key={`${getDiaryFeedbackKey(feedback)}:${activeTab}`}
          testID="diary-rewrite-reference-body"
          style={[styles.referenceScroll, { maxHeight }]}
          contentContainerStyle={styles.referenceContent}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {activeTab === "mission" ? (
            <>
              {missionText ? <Text style={styles.missionText}>{missionText}</Text> : null}
              {starter ? <Text style={styles.exampleText}>{starter}</Text> : null}
              <DiaryRewriteIdeas
                ideas={ideas}
                hasDivider={Boolean(missionText || starter)}
                defaultExpanded={feedback.diaryAnswerBand === "DIARY_NOT_ENGLISH"}
              />
            </>
          ) : <DiaryFixPoints fixPoints={fixPoints} hideAnswers onReveal={onRevealFixPoint} />}
        </ScrollView>
      ) : null}
    </View>
  );
}
