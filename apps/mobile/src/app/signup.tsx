import { router, useLocalSearchParams } from "expo-router";
import type { Href } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, type TextInput, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthBackPill, AuthCheckMark, authStyles } from "@/components/auth/auth-parts";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { ApiError, completeRegistration, sendRegistrationCode } from "@/lib/api";
import { leaveAuthScreens, useAuthNavigation } from "@/lib/auth-navigation";
import { resolvePostLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

type ConsentToggleProps = {
  label: string;
  description?: string;
  active: boolean;
  onPress: () => void;
  onView?: () => void;
  viewLabel?: string;
};

function ConsentToggle({
  label,
  description,
  active,
  onPress,
  onView,
  viewLabel = "보기"
}: ConsentToggleProps) {
  return (
    <View style={styles.consentCard}>
      <Pressable
        style={styles.consentMainRow}
        onPress={onPress}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: active }}
      >
        <View style={[styles.checkbox, active && styles.checkboxActive]}>
          {active ? <AuthCheckMark /> : null}
        </View>
        <View style={styles.consentTextWrap}>
          <Text style={styles.consentLabel}>{label}</Text>
          {description ? <Text style={styles.consentDescription}>{description}</Text> : null}
        </View>
      </Pressable>

      {onView ? (
        <Pressable
          style={styles.viewButton}
          onPress={onView}
          accessibilityRole="button"
          accessibilityLabel={`${label} ${viewLabel}`}
        >
          <Text style={styles.viewButtonText}>{viewLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function normalizeQueryParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }

  return value?.trim() ?? "";
}

export default function SignupScreen() {
  const params = useLocalSearchParams<{ redirectTo?: string | string[] }>();
  const { signIn } = useSession();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const emailRef = useRef<TextInput>(null);
  const codeRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [isAgeConfirmed, setIsAgeConfirmed] = useState(false);
  const [isPrivacyConsentChecked, setIsPrivacyConsentChecked] = useState(false);
  const [isPrivacyPolicyChecked, setIsPrivacyPolicyChecked] = useState(false);
  const [codeNotice, setCodeNotice] = useState("");
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [hasSentVerificationCode, setHasSentVerificationCode] = useState(false);
  const postLoginHref = useMemo(() => resolvePostLoginHref(params.redirectTo), [params.redirectTo]);
  const navigation = useAuthNavigation();
  const loginHref = useMemo<Href>(() => {
    const redirectTo = normalizeQueryParam(params.redirectTo);
    return (redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : "/login") as Href;
  }, [params.redirectTo]);

  function validateRequiredConsents() {
    if (!isAgeConfirmed) {
      return "만 14세 이상인지 먼저 확인해 주세요.";
    }

    if (!isPrivacyConsentChecked) {
      return "개인정보 수집·이용 동의가 필요해요.";
    }

    if (!isPrivacyPolicyChecked) {
      return "개인정보처리방침 확인이 필요해요.";
    }

    return "";
  }

  async function handleSendCode() {
    const consentError = validateRequiredConsents();
    if (consentError) {
      setError(consentError);
      return;
    }

    if (!email.trim()) {
      setError("이메일 주소를 입력해 주세요.");
      return;
    }

    try {
      setIsSendingCode(true);
      setError("");
      const notice = await sendRegistrationCode({
        email: email.trim()
      });
      setHasSentVerificationCode(true);
      setCodeNotice(notice.message || "인증코드를 이메일로 보냈어요.");
      codeRef.current?.focus();
    } catch (caughtError) {
      setError(caughtError instanceof ApiError ? caughtError.message : "인증코드를 보내지 못했어요.");
    } finally {
      setIsSendingCode(false);
    }
  }

  async function handleCompleteSignup() {
    if (isSubmitting) return;
    const consentError = validateRequiredConsents();
    if (consentError) {
      setError(consentError);
      return;
    }

    if (!displayName.trim()) {
      setError("닉네임을 입력해 주세요.");
      return;
    }

    if (!email.trim()) {
      setError("이메일 주소를 입력해 주세요.");
      return;
    }

    if (!verificationCode.trim()) {
      setError("인증코드를 입력해 주세요.");
      return;
    }

    if (!password.trim()) {
      setError("비밀번호를 입력해 주세요.");
      return;
    }

    if (password.trim().length < 8) {
      setError("비밀번호는 8자 이상이어야 해요.");
      return;
    }

    if (password !== passwordConfirm) {
      setError("비밀번호 확인이 일치하지 않아요.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError("");
      await completeRegistration({
        email: email.trim(),
        code: verificationCode.trim(),
        password,
        displayName: displayName.trim()
      });
      await signIn({
        email: email.trim(),
        password,
        rememberMe: true
      });
      leaveAuthScreens(navigation, postLoginHref);
    } catch (caughtError) {
      setError(caughtError instanceof ApiError ? caughtError.message : "회원가입을 완료하지 못했어요.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function openLegalDocument(document: "privacy-policy" | "privacy-consent") {
    router.push({
      pathname: "/legal/[document]",
      params: {
        document
      }
    });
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
              회원가입
            </Text>
            <Text style={styles.heroDescription}>
              이메일 인증을 마치면 바로 라이트루프를 시작할 수 있어요.
            </Text>
          </View>

          <View style={styles.panel}>
            <View style={styles.formSection}>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>닉네임</Text>
                <AppTextInput
                  style={styles.input}
                  placeholder="앱에서 보여질 이름을 입력해 주세요."
                  placeholderTextColor={colors.inkMute}
                  value={displayName}
                  onChangeText={setDisplayName}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => emailRef.current?.focus()}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>이메일</Text>
                <AppTextInput
                  style={styles.input}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  ref={emailRef}
                  textContentType="username"
                  autoComplete="email"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  placeholder="이메일 주소를 입력해 주세요."
                  placeholderTextColor={colors.inkMute}
                  value={email}
                  onChangeText={setEmail}
                />
              </View>

              <Pressable
                style={[styles.secondaryButton, isSendingCode && styles.disabledButton]}
                accessibilityRole="button"
                onPress={() => void handleSendCode()}
                disabled={isSendingCode}
              >
                {isSendingCode ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <Text style={styles.secondaryButtonText}>
                    {hasSentVerificationCode ? "인증코드 다시 받기" : "인증코드 받기"}
                  </Text>
                )}
              </Pressable>

              {codeNotice ? <Text style={styles.noticeText}>{codeNotice}</Text> : null}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>인증코드</Text>
                <AppTextInput
                  style={styles.input}
                  keyboardType="number-pad"
                  ref={codeRef}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                  placeholder="이메일로 받은 6자리 코드를 입력해 주세요."
                  placeholderTextColor={colors.inkMute}
                  value={verificationCode}
                  onChangeText={setVerificationCode}
                  maxLength={6}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>비밀번호</Text>
                <AppTextInput
                  style={styles.input}
                  secureTextEntry
                  ref={passwordRef}
                  passwordToggleLabel="비밀번호"
                  textContentType="newPassword"
                  autoComplete="new-password"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => confirmRef.current?.focus()}
                  placeholder="8자 이상 비밀번호를 입력해 주세요."
                  placeholderTextColor={colors.inkMute}
                  value={password}
                  onChangeText={setPassword}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>비밀번호 확인</Text>
                <AppTextInput
                  style={styles.input}
                  secureTextEntry
                  ref={confirmRef}
                  passwordToggleLabel="비밀번호 확인"
                  textContentType="newPassword"
                  autoComplete="new-password"
                  returnKeyType="done"
                  onSubmitEditing={handleCompleteSignup}
                  placeholder="비밀번호를 한 번 더 입력해 주세요."
                  placeholderTextColor={colors.inkMute}
                  value={passwordConfirm}
                  onChangeText={setPasswordConfirm}
                />
              </View>
            </View>

            <View style={styles.consentSection}>
              <Text style={styles.consentSectionTitle}>필수 확인</Text>

              <ConsentToggle
                label="[필수] 만 14세 이상입니다."
                description="만 14세 미만은 현재 가입할 수 없어요."
                active={isAgeConfirmed}
                onPress={() => setIsAgeConfirmed((current) => !current)}
              />

              <ConsentToggle
                label="[필수] 개인정보 수집·이용에 동의합니다."
                description="회원가입과 계정 관리, 학습 기록 제공을 위한 최소 정보 처리에 동의해 주세요."
                active={isPrivacyConsentChecked}
                onPress={() => setIsPrivacyConsentChecked((current) => !current)}
                onView={() => openLegalDocument("privacy-consent")}
              />

              <ConsentToggle
                label="[필수] 개인정보처리방침을 확인했습니다."
                description="개인정보 처리 항목, 보관 기간, AI 기능 관련 안내를 확인해 주세요."
                active={isPrivacyPolicyChecked}
                onPress={() => setIsPrivacyPolicyChecked((current) => !current)}
                onView={() => openLegalDocument("privacy-policy")}
              />
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Pressable
              style={[styles.primaryButton, isSubmitting && styles.disabledButton]}
              accessibilityRole="button"
              onPress={() => void handleCompleteSignup()}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <Text style={styles.primaryButtonText}>회원가입 완료</Text>
              )}
            </Pressable>

            <Text style={styles.helperText}>
              인증코드는 3분 동안 유효해요. 코드를 받은 뒤 회원가입 완료를 눌러 주세요.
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
  formSection: { gap: space.md },
  fieldGroup: authStyles.fieldGroup,
  fieldLabel: authStyles.fieldLabel,
  input: authStyles.input,
  secondaryButton: authStyles.secondaryButton,
  secondaryButtonText: authStyles.secondaryButtonText,
  primaryButton: authStyles.primaryButton,
  primaryButtonText: authStyles.primaryButtonText,
  disabledButton: authStyles.disabledButton,
  noticeText: authStyles.noticeText,
  consentSection: { gap: space.sm + 2 },
  consentSectionTitle: { ...type.label, fontSize: 15, color: colors.ink, fontFamily: fontFamilyFor("800") },
  consentCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.sm,
    paddingLeft: space.md,
    paddingRight: space.sm
  },
  consentMainRow: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "flex-start", gap: space.md },
  checkbox: { ...authStyles.checkbox, marginTop: 1 },
  checkboxActive: authStyles.checkboxActive,
  consentTextWrap: { flex: 1, gap: 2 },
  consentLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  consentDescription: { ...type.caption, color: colors.inkSoft },
  viewButton: {
    minHeight: minTouch,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: space.md
  },
  viewButtonText: { ...type.label, fontSize: 13, color: colors.ink, fontFamily: fontFamilyFor("700") },
  errorText: authStyles.errorText,
  helperText: authStyles.helperText
});
