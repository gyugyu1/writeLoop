import Constants from "expo-constants";
import * as Device from "expo-device";
import { router, useLocalSearchParams } from "expo-router";
import { goToLobby } from "@/lib/lobby-navigation";
import { useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { KeyboardFrame } from "@/components/keyboard-frame";
import BottomBar from "@/components/loop-card/bottom-bar";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import PillButton from "@/components/loop-card/pill-button";
import TopPillBar from "@/components/loop-card/top-pill-bar";
import { submitUserFeedback } from "@/lib/api";
import type { UserFeedbackCategory } from "@/lib/types";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

const MAX_MESSAGE_LENGTH = 2_000;

const CATEGORY_OPTIONS: {
  value: UserFeedbackCategory;
  label: string;
  description: string;
}[] = [
  {
    value: "BUG",
    label: "오류 신고",
    description: "멈춤, 잘못된 화면이나 피드백을 알려주세요."
  },
  {
    value: "IDEA",
    label: "개선 아이디어",
    description: "더 편하고 유용해질 방법을 들려주세요."
  },
  {
    value: "OTHER",
    label: "기타 의견",
    description: "응원이나 그 밖의 이야기도 좋아요."
  }
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function normalizeRouteValue(value: string | string[] | undefined, maxLength: number) {
  return firstParam(value).trim().slice(0, maxLength);
}

function getInitialCategory(value: string | string[] | undefined, hasErrorCode: boolean) {
  const normalized = firstParam(value).trim().toUpperCase();
  if (normalized === "BUG" || normalized === "IDEA" || normalized === "OTHER") {
    return normalized as UserFeedbackCategory;
  }
  return hasErrorCode ? "BUG" : "IDEA";
}

export default function SupportFeedbackScreen() {
  const params = useLocalSearchParams<{
    source?: string | string[];
    errorCode?: string | string[];
    category?: string | string[];
  }>();
  const sourceScreen = useMemo(() => normalizeRouteValue(params.source, 80) || "unknown", [params.source]);
  const errorCode = useMemo(() => normalizeRouteValue(params.errorCode, 120), [params.errorCode]);
  const [category, setCategory] = useState<UserFeedbackCategory>(() =>
    getInitialCategory(params.category, Boolean(errorCode))
  );
  const [message, setMessage] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [isComplete, setIsComplete] = useState(false);

  const trimmedMessage = message.trim();
  const canSubmit = trimmedMessage.length >= 5 && !isSubmitting;

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    goToLobby();
  }

  async function handleSubmit() {
    if (!canSubmit) {
      setError("의견을 5자 이상 적어 주세요.");
      return;
    }

    setIsSubmitting(true);
    setError("");
    try {
      await submitUserFeedback({
        category,
        message: trimmedMessage,
        contactEmail: contactEmail.trim() || undefined,
        sourceScreen,
        appVersion: Constants.expoConfig?.version ?? "0.0.0",
        platform: Platform.OS,
        osVersion: String(Platform.Version),
        deviceModel: Device.modelName ?? undefined,
        errorCode: errorCode || undefined
      });
      setIsComplete(true);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "의견을 보내지 못했어요.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <View style={styles.safeArea}>
      <TopPillBar title="의견 보내기" leading="back" onPressLeading={handleBack} />
      <KeyboardFrame style={styles.keyboardFrame}>
        {isComplete ? (
          <>
            <View style={styles.completeWrap}>
              <MascotBubble>
                <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">
                  소중한 의견을 받았어요
                </Text>
                <Text style={styles.bubbleBody}>
                  보내주신 내용을 살펴보고 라이트루프를 더 편하게 다듬을게요.
                </Text>
              </MascotBubble>
            </View>
            <BottomBar>
              <PillButton
                label="홈으로 돌아가기"
                variant="primary"
                size="large"
                onPress={() => goToLobby()}
                style={styles.grow}
              />
            </BottomBar>
          </>
        ) : (
          <>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
            >
              <MascotBubble>
                <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">
                  어떤 점을 다듬으면 좋을까요?
                </Text>
                <Text style={styles.bubbleBody}>
                  짧은 의견도 좋아요. 보내주신 내용은 제품을 개선하는 데 직접 활용할게요.
                </Text>
              </MascotBubble>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>의견 종류</Text>
                <View style={styles.categoryList} accessibilityRole="radiogroup">
                  {CATEGORY_OPTIONS.map((option) => {
                    const isSelected = category === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected, checked: isSelected }}
                        onPress={() => setCategory(option.value)}
                        style={[styles.categoryCard, isSelected && styles.categoryCardSelected]}
                      >
                        <View style={[styles.radioDot, isSelected && styles.radioDotSelected]}>
                          {isSelected ? <View style={styles.radioDotCenter} /> : null}
                        </View>
                        <View style={styles.categoryCopy}>
                          <Text style={[styles.categoryLabel, isSelected && styles.categoryLabelSelected]}>
                            {option.label}
                          </Text>
                          <Text style={styles.categoryDescription}>{option.description}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.section}>
                <View style={styles.labelRow}>
                  <Text style={styles.sectionTitle}>의견 내용</Text>
                  <Text style={styles.counter}>{message.length}/{MAX_MESSAGE_LENGTH}</Text>
                </View>
                <AppTextInput
                  accessibilityLabel="의견 내용"
                  value={message}
                  onChangeText={(value) => {
                    setMessage(value.slice(0, MAX_MESSAGE_LENGTH));
                    if (error) {
                      setError("");
                    }
                  }}
                  multiline
                  textAlignVertical="top"
                  placeholder="어떤 상황에서 무엇이 불편했는지, 어떻게 바뀌면 좋을지 적어 주세요."
                  placeholderTextColor={colors.inkMute}
                  style={styles.messageInput}
                />
              </View>

              <View style={styles.section}>
                <View style={styles.labelRow}>
                  <Text style={styles.sectionTitle}>답변받을 이메일</Text>
                  <Text style={styles.optionalLabel}>선택 사항</Text>
                </View>
                <AppTextInput
                  accessibilityLabel="답변받을 이메일"
                  value={contactEmail}
                  onChangeText={setContactEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="답변이 필요하면 입력해 주세요."
                  placeholderTextColor={colors.inkMute}
                  style={styles.emailInput}
                />
              </View>

              <View style={styles.privacyCard}>
                <Text style={styles.privacyTitle}>함께 전달되는 정보</Text>
                <Text style={styles.privacyBody}>
                  오류 확인을 위해 앱 버전, 기기 종류와 현재 화면이 함께 전달돼요. 작성한 영어 문장은 자동으로 보내지지 않아요.
                </Text>
              </View>

              {error ? (
                <Text style={styles.errorText} accessibilityLiveRegion="polite">
                  {error}
                </Text>
              ) : null}
            </ScrollView>
            <BottomBar>
              <PillButton
                label="의견 보내기"
                variant="primary"
                size="large"
                disabled={!canSubmit}
                loading={isSubmitting}
                accessibilityHint={canSubmit ? undefined : "의견을 5자 이상 적으면 보낼 수 있어요"}
                onPress={() => void handleSubmit()}
                style={styles.grow}
              />
            </BottomBar>
          </>
        )}
      </KeyboardFrame>
    </View>
  );
}

// 모양은 src/theme/loop-card.ts의 공통 값만 쓴다. 큰 제목은 라룹이 말풍선 안의 한 줄뿐이다.
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  keyboardFrame: { flex: 1 },
  grow: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl,
    gap: space.xl
  },
  title: { ...type.mission, color: colors.ink },
  bubbleBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  section: { gap: space.sm + 2 },
  sectionTitle: { ...type.label, fontSize: 15, color: colors.ink, fontFamily: fontFamilyFor("700") },
  labelRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
  optionalLabel: { ...type.caption, color: colors.inkMute },
  counter: { ...type.caption, color: colors.inkMute },
  categoryList: { gap: space.sm },
  categoryCard: {
    minHeight: minTouch + 16,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.stampEmpty,
    backgroundColor: colors.panel,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  categoryCardSelected: { borderColor: colors.line, backgroundColor: colors.sunken },
  radioDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.stampEmpty,
    alignItems: "center",
    justifyContent: "center"
  },
  radioDotSelected: { borderColor: colors.line },
  radioDotCenter: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.line },
  categoryCopy: { flex: 1, gap: 2 },
  categoryLabel: { ...type.button, color: colors.inkSoft },
  categoryLabelSelected: { color: colors.ink, fontFamily: fontFamilyFor("800") },
  categoryDescription: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkMute },
  messageInput: {
    ...type.body,
    minHeight: 160,
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    color: colors.ink,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md
  },
  emailInput: {
    ...type.body,
    minHeight: minTouch + 4,
    borderRadius: radius.field,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    color: colors.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm
  },
  privacyCard: {
    gap: space.xs,
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  privacyTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  privacyBody: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  errorText: { ...type.label, fontFamily: fontFamilyFor("600"), color: colors.removed },
  completeWrap: { flex: 1, justifyContent: "center", paddingHorizontal: space.lg }
});
