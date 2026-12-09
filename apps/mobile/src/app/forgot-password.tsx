import { router, useLocalSearchParams } from "expo-router";
import type { Href } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, type TextInput, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { SafeAreaView } from "react-native-safe-area-context";
import { AUTH_SAFE_AREA_EDGES, AuthBackPill, authStyles } from "@/components/auth/auth-parts";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { colors, radius, space, type } from "@/theme/loop-card";
import { ApiError, resetPassword, sendPasswordResetCode, verifyPasswordResetCode } from "@/lib/api";
import { fontFamilyFor } from "@/theme/fonts";

// 서버의 재설정 코드 유효 시간(AuthService.VERIFICATION_CODE_TTL)과 같다.
const CODE_LIMIT_MS = 3 * 60 * 1000;
const CODE_LENGTH = 6;
const MIN_PASSWORD_LENGTH = 8;
const CODE_EXPIRED_MESSAGE = "인증코드 입력 시간이 지났어요. 다시 받아 주세요.";

function normalizeQueryParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }

  return value?.trim() ?? "";
}

function errorMessage(caughtError: unknown, fallbackMessage: string) {
  return caughtError instanceof ApiError ? caughtError.message : fallbackMessage;
}

export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string | string[]; redirectTo?: string | string[] }>();
  const redirectTo = useMemo(() => normalizeQueryParam(params.redirectTo), [params.redirectTo]);
  const [email, setEmail] = useState(() => normalizeQueryParam(params.email));
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [isCodeVerified, setIsCodeVerified] = useState(false);
  const [codeDeadline, setCodeDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const codeInputRef = useRef<TextInput>(null);
  const newPasswordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);
  // 코드 받기 요청마다, 그리고 이메일을 고치면 늘린다. 값이 다른 send-code 응답은 버린다.
  // 코드 칸을 고쳐도 늘리지 않는다. 다시 받기가 성공하면 그 칸을 비우기 때문이다.
  const sendVersionRef = useRef(0);
  // 코드 받기·이메일 고침·코드 고침·확인 요청마다 늘린다. 값이 다른 verify-code 응답은 버린다.
  const verifyVersionRef = useRef(0);

  const emailLoginHref = useMemo<Href>(() => {
    return (redirectTo
      ? `/login?mode=email&redirectTo=${encodeURIComponent(redirectTo)}`
      : "/login?mode=email") as Href;
  }, [redirectTo]);

  useEffect(() => {
    if (codeDeadline === null) {
      return;
    }

    setNow(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= codeDeadline) {
        clearInterval(timer);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [codeDeadline]);

  const remainingMs = codeDeadline === null ? 0 : Math.max(0, codeDeadline - now);
  const isCodeExpired = codeDeadline !== null && remainingMs === 0;
  const remainingLabel = `${Math.floor(remainingMs / 60000)}:${String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, "0")}`;

  function handleEmailChange(nextEmail: string) {
    setEmail(nextEmail);
    if (!isCodeSent && !isSendingCode) {
      return;
    }

    sendVersionRef.current += 1;
    verifyVersionRef.current += 1;
    setIsCodeSent(false);
    setIsCodeVerified(false);
    setIsSendingCode(false);
    setIsVerifyingCode(false);
    setCodeDeadline(null);
    setCode("");
    setNewPassword("");
    setConfirmPassword("");
    setNotice("");
    setError("");
  }

  async function handleSendCode() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("이메일을 입력해 주세요.");
      setNotice("");
      return;
    }

    sendVersionRef.current += 1;
    verifyVersionRef.current += 1;
    const version = sendVersionRef.current;
    setIsSendingCode(true);
    setIsVerifyingCode(false);
    setError("");
    setNotice("");

    try {
      const response = await sendPasswordResetCode({ email: trimmedEmail });
      if (version !== sendVersionRef.current) {
        return;
      }
      // 기다리는 사이 코드 칸을 고쳐 보낸 확인 요청이 있으면 그 응답은 버린다.
      verifyVersionRef.current += 1;
      setIsVerifyingCode(false);
      setError("");
      setIsCodeSent(true);
      setIsCodeVerified(false);
      setCode("");
      setNewPassword("");
      setConfirmPassword("");
      const sentAt = Date.now();
      setNow(sentAt);
      setCodeDeadline(sentAt + CODE_LIMIT_MS);
      setNotice(response.message);
    } catch (caughtError: unknown) {
      if (version !== sendVersionRef.current) {
        return;
      }
      setError(errorMessage(caughtError, "인증코드를 보내지 못했어요."));
    } finally {
      if (version === sendVersionRef.current) {
        setIsSendingCode(false);
      }
    }
  }

  async function verifyCode(fullCode: string) {
    verifyVersionRef.current += 1;
    const version = verifyVersionRef.current;
    setIsVerifyingCode(true);
    setError("");
    setNotice("");

    try {
      const response = await verifyPasswordResetCode({ email: email.trim(), code: fullCode });
      if (version !== verifyVersionRef.current) {
        return;
      }
      setIsCodeVerified(true);
      setNotice(response.message);
    } catch (caughtError: unknown) {
      if (version !== verifyVersionRef.current) {
        return;
      }
      setIsCodeVerified(false);
      setError(errorMessage(caughtError, "인증코드를 확인하지 못했어요."));
    } finally {
      if (version === verifyVersionRef.current) {
        setIsVerifyingCode(false);
      }
    }
  }

  function handleCodeChange(value: string) {
    const nextCode = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (nextCode === code) {
      return;
    }

    setCode(nextCode);
    verifyVersionRef.current += 1;
    setIsVerifyingCode(false);
    if (isCodeVerified) {
      setIsCodeVerified(false);
      setNewPassword("");
      setConfirmPassword("");
      setNotice("");
    }

    if (nextCode.length === CODE_LENGTH && !isCodeExpired) {
      void verifyCode(nextCode);
    }
  }

  async function handleResetPassword() {
    if (isResetting) return;
    if (isCodeExpired) {
      setError(CODE_EXPIRED_MESSAGE);
      setNotice("");
      return;
    }

    if (!newPassword.trim() || !confirmPassword.trim()) {
      setError("새 비밀번호를 두 번 입력해 주세요.");
      setNotice("");
      return;
    }

    if (newPassword.trim().length < MIN_PASSWORD_LENGTH) {
      setError("비밀번호는 8자 이상이어야 해요.");
      setNotice("");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("새 비밀번호와 비밀번호 확인이 달라요.");
      setNotice("");
      return;
    }

    const trimmedEmail = email.trim();
    setIsResetting(true);
    setError("");
    setNotice("");

    try {
      // 서버에서 비밀번호가 바뀌었으면 그 사이 칸이 바뀌었어도 로그인 화면으로 보낸다.
      await resetPassword({ email: trimmedEmail, code, newPassword });
      const loginQuery = [
        "mode=email",
        "reset=done",
        `email=${encodeURIComponent(trimmedEmail)}`,
        redirectTo ? `redirectTo=${encodeURIComponent(redirectTo)}` : ""
      ]
        .filter(Boolean)
        .join("&");
      router.replace(`/login?${loginQuery}` as Href);
    } catch (caughtError: unknown) {
      setError(errorMessage(caughtError, "비밀번호를 바꾸지 못했어요."));
    } finally {
      setIsResetting(false);
    }
  }

  const codeHint = isCodeExpired
    ? CODE_EXPIRED_MESSAGE
    : isVerifyingCode
      ? "코드를 확인하고 있어요..."
      : isCodeVerified
        ? "코드를 확인했어요."
        : "6자리를 다 넣으면 바로 확인해요.";

  return (
    <SafeAreaView style={styles.safeArea} edges={AUTH_SAFE_AREA_EDGES}>
      <KeyboardFrame style={styles.keyboardFrame}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <AuthBackPill onPress={() => router.replace(emailLoginHref)} />
          </View>

          <View style={styles.hero}>
            <Text style={styles.title} accessibilityRole="header">
              비밀번호 찾기
            </Text>
            <Text style={styles.description}>가입한 이메일로 인증코드를 보내드려요.</Text>
            <Text style={styles.subDescription}>
              소셜 로그인(구글·애플 등)으로 가입한 계정은 비밀번호가 없어요. 그 버튼으로 로그인해 주세요.
            </Text>
          </View>

          <View style={styles.panel}>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>이메일</Text>
              <AppTextInput
                style={styles.input}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                placeholder="가입한 이메일을 입력해 주세요"
                placeholderTextColor={colors.inkMute}
                value={email}
                onChangeText={handleEmailChange}
                returnKeyType={isCodeSent && !isCodeExpired ? "next" : "go"}
                onSubmitEditing={() => {
                  if (isCodeSent && !isCodeExpired) codeInputRef.current?.focus();
                  else if (!isSendingCode && !isResetting) void handleSendCode();
                }}
                editable={!isResetting}
              />
            </View>

            <Pressable
              style={[styles.secondaryButton, (isSendingCode || isResetting) && styles.disabledButton]}
              onPress={() => void handleSendCode()}
              disabled={isSendingCode || isResetting}
              accessibilityRole="button"
            >
              {isSendingCode ? (
                <ActivityIndicator color={colors.ink} />
              ) : (
                <Text style={styles.secondaryButtonText}>{isCodeSent ? "인증코드 다시 받기" : "인증코드 받기"}</Text>
              )}
            </Pressable>

            {isCodeSent ? (
              <View style={styles.fieldGroup}>
                <View style={styles.fieldHeader}>
                  <Text style={styles.fieldLabel}>인증코드</Text>
                  {!isCodeExpired ? <Text style={styles.timerPill}>{remainingLabel}</Text> : null}
                </View>
                <AppTextInput
                  style={[styles.input, isCodeExpired && styles.inputDisabled]}
                  ref={codeInputRef}
                  autoFocus
                  returnKeyType={isCodeVerified ? "next" : "done"}
                  onSubmitEditing={() => newPasswordRef.current?.focus()}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  maxLength={CODE_LENGTH}
                  placeholder="메일로 받은 6자리 코드"
                  placeholderTextColor={colors.inkMute}
                  value={code}
                  onChangeText={handleCodeChange}
                  editable={!isCodeExpired && !isResetting}
                />
                <Text
                  style={[styles.hintText, isCodeExpired && styles.hintTextWarning]}
                  accessibilityLiveRegion={isCodeExpired ? "polite" : "none"}
                >
                  {codeHint}
                </Text>
              </View>
            ) : null}

            {isCodeVerified ? (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>새 비밀번호</Text>
                  <AppTextInput
                    style={styles.input}
                    secureTextEntry
                    autoCapitalize="none"
                    textContentType="newPassword"
                    autoComplete="new-password"
                    placeholder="8자 이상 입력해 주세요"
                    placeholderTextColor={colors.inkMute}
                    ref={newPasswordRef}
                    passwordToggleLabel="새 비밀번호"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                    value={newPassword}
                    onChangeText={setNewPassword}
                  />
                </View>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>비밀번호 확인</Text>
                  <AppTextInput
                    style={styles.input}
                    secureTextEntry
                    autoCapitalize="none"
                    textContentType="newPassword"
                    autoComplete="new-password"
                    placeholder="한 번 더 입력해 주세요"
                    placeholderTextColor={colors.inkMute}
                    ref={confirmPasswordRef}
                    passwordToggleLabel="비밀번호 확인"
                    returnKeyType="done"
                    onSubmitEditing={handleResetPassword}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                  />
                </View>
              </>
            ) : null}

            {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            {isCodeVerified ? (
              <Pressable
                style={[styles.primaryButton, isResetting && styles.disabledButton]}
                onPress={() => void handleResetPassword()}
                disabled={isResetting}
                accessibilityRole="button"
              >
                {isResetting ? (
                  <ActivityIndicator color={colors.onAccent} />
                ) : (
                  <Text style={styles.primaryButtonText}>비밀번호 바꾸기</Text>
                )}
              </Pressable>
            ) : null}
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
    flexGrow: 1,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl + 8,
    gap: space.lg
  },
  header: { width: "100%", alignItems: "flex-start" },
  hero: { gap: space.sm },
  title: authStyles.pageTitle,
  description: authStyles.pageDescription,
  subDescription: authStyles.helperText,
  panel: authStyles.panel,
  fieldGroup: authStyles.fieldGroup,
  fieldHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  fieldLabel: authStyles.fieldLabel,
  timerPill: {
    ...type.label,
    fontSize: 13,
    color: colors.ink,
    fontFamily: fontFamilyFor("700"),
    fontVariant: ["tabular-nums"],
    borderRadius: radius.pill,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.md,
    paddingVertical: 2,
    overflow: "hidden"
  },
  input: authStyles.input,
  inputDisabled: authStyles.inputLocked,
  hintText: { ...type.caption, color: colors.inkMute },
  hintTextWarning: { color: colors.removed, fontFamily: fontFamilyFor("700") },
  noticeText: authStyles.noticeText,
  errorText: authStyles.errorText,
  secondaryButton: authStyles.secondaryButton,
  secondaryButtonText: authStyles.secondaryButtonText,
  primaryButton: authStyles.primaryButton,
  primaryButtonText: authStyles.primaryButtonText,
  disabledButton: authStyles.disabledButton
});
