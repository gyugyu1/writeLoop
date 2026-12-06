import { router, useLocalSearchParams } from "expo-router";
import type { Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ApiError,
  completeSocialRegistration,
  getPendingSocialRegistration
} from "@/lib/api";
import { AuthBackPill, authStyles } from "@/components/auth/auth-parts";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { leaveAuthScreens, useAuthNavigation } from "@/lib/auth-navigation";
import { resolvePostLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import { colors, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

function normalizeQueryParam(value?: string | string[] | null) {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }

  return value?.trim() ?? "";
}

function getProviderLabel(provider: string | string[] | null | undefined) {
  switch (normalizeQueryParam(provider).toLowerCase()) {
    case "naver":
      return "네이버";
    case "google":
      return "Google";
    case "kakao":
      return "카카오";
    default:
      return "소셜";
  }
}

export default function SocialSignupScreen() {
  const params = useLocalSearchParams<{
    token?: string | string[];
    provider?: string | string[];
    redirectTo?: string | string[];
  }>();
  const { setSessionUser } = useSession();
  const [displayName, setDisplayName] = useState("");
  const [providerLabel, setProviderLabel] = useState(() => getProviderLabel(params.provider));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const token = useMemo(() => normalizeQueryParam(params.token), [params.token]);
  const redirectTo = useMemo(() => normalizeQueryParam(params.redirectTo), [params.redirectTo]);
  const postLoginHref = useMemo(() => resolvePostLoginHref(redirectTo), [redirectTo]);
  const navigation = useAuthNavigation();
  const loginHref = useMemo<Href>(() => {
    return (redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : "/login") as Href;
  }, [redirectTo]);

  useEffect(() => {
    let cancelled = false;

    async function loadPendingRegistration() {
      if (!token) {
        if (!cancelled) {
          setError("소셜 가입 정보를 찾지 못했어요. 다시 로그인해 주세요.");
          setIsLoading(false);
        }
        return;
      }

      try {
        const pending = await getPendingSocialRegistration(token);
        if (cancelled) {
          return;
        }

        const nextProviderLabel = getProviderLabel(pending.provider);
        setProviderLabel(nextProviderLabel);
        setDisplayName(pending.suggestedDisplayName ?? "");
        setNotice(`${nextProviderLabel} 계정으로 가입을 이어가고 있어요.`);
      } catch (caughtError) {
        if (cancelled) {
          return;
        }

        setError(
          caughtError instanceof ApiError
            ? caughtError.message
            : "소셜 가입 정보를 불러오지 못했어요."
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadPendingRegistration();

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleCompleteSignup() {
    if (isLoading || isSubmitting) return;
    if (!token) {
      setError("소셜 가입 정보를 찾지 못했어요. 다시 로그인해 주세요.");
      return;
    }

    if (!displayName.trim()) {
      setError("닉네임을 입력해 주세요.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");
      const user = await completeSocialRegistration({
        token,
        displayName: displayName.trim()
      });
      setSessionUser(user);
      leaveAuthScreens(navigation, postLoginHref);
    } catch (caughtError) {
      setError(
        caughtError instanceof ApiError
          ? caughtError.message
          : "소셜 가입을 완료하지 못했어요."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardFrame style={styles.keyboardFrame}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <AuthBackPill label="로그인으로" onPress={() => router.replace(loginHref)} />
          </View>

          <View style={styles.heroSection}>
            <Text style={styles.pageTitle} accessibilityRole="header">
              닉네임 설정
            </Text>
            <Text style={styles.heroDescription}>
              소셜 로그인은 거의 끝났어요. 앞으로 쓸 닉네임만 정해 주세요.
            </Text>
          </View>

          <View style={styles.panel}>
            <View style={styles.badgeWrap}>
              <Text style={styles.providerBadge}>{providerLabel}</Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>닉네임</Text>
              <AppTextInput
                style={styles.input}
                placeholder="앱에서 사용할 닉네임을 입력해 주세요."
                placeholderTextColor={colors.inkMute}
                value={displayName}
                onChangeText={setDisplayName}
                returnKeyType="done"
                onSubmitEditing={handleCompleteSignup}
                editable={!isLoading && !isSubmitting}
              />
            </View>

            {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Pressable
              style={[styles.primaryButton, (isLoading || isSubmitting) && styles.disabledButton]}
              onPress={() => void handleCompleteSignup()}
              accessibilityRole="button"
              accessibilityState={{ disabled: isLoading || isSubmitting, busy: isSubmitting }}
              disabled={isLoading || isSubmitting}
            >
              {isLoading || isSubmitting ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <Text style={styles.primaryButtonText}>가입 완료</Text>
              )}
            </Pressable>

            <Text style={styles.helperText}>
              닉네임은 다른 사용자와 중복되지 않게 확인돼요. 나중에 내정보에서 바꿀 수 있어요.
            </Text>
          </View>
        </ScrollView>
      </KeyboardFrame>
    </SafeAreaView>
  );
}

// 모양은 공통 값(src/theme/loop-card.ts)과 인증 화면 공통 모양(auth-parts)을 쓴다.
const styles = StyleSheet.create({
  safeArea: authStyles.safeArea,
  keyboardFrame: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl + 8,
    gap: space.lg
  },
  topBar: { flexDirection: "row", justifyContent: "flex-start" },
  heroSection: { gap: space.sm },
  pageTitle: authStyles.pageTitle,
  heroDescription: authStyles.pageDescription,
  panel: authStyles.panel,
  badgeWrap: { flexDirection: "row" },
  providerBadge: {
    ...type.label,
    fontSize: 13,
    color: colors.ink,
    fontFamily: fontFamilyFor("700"),
    borderRadius: radius.pill,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    overflow: "hidden"
  },
  fieldGroup: authStyles.fieldGroup,
  fieldLabel: authStyles.fieldLabel,
  input: authStyles.input,
  noticeText: authStyles.noticeText,
  errorText: authStyles.errorText,
  primaryButton: authStyles.primaryButton,
  primaryButtonText: authStyles.primaryButtonText,
  helperText: authStyles.helperText,
  disabledButton: authStyles.disabledButton
});
