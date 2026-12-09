import * as AppleAuthentication from "expo-apple-authentication";
import { router, useLocalSearchParams } from "expo-router";
import type { Href } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, type TextInput, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { SafeAreaView } from "react-native-safe-area-context";
import { AUTH_SAFE_AREA_EDGES, AuthBackPill, AuthCheckMark, authStyles } from "@/components/auth/auth-parts";
import { KeyboardFrame } from "@/components/keyboard-frame";
import { ApiError } from "@/lib/api";
import { isTopScreen, leaveAuthScreens, useAuthNavigation } from "@/lib/auth-navigation";
import { resolvePostLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import type { SocialProvider } from "@/lib/types";
import { colors, lineWidth, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

type SocialButtonConfig = {
  provider: SocialProvider;
  label: string;
  icon: number;
  iconSize: number;
  backgroundColor: string;
  textColor: string;
  borderColor?: string;
};

type UtilityToggleProps = {
  label: string;
  active: boolean;
  onPress: () => void;
};

const writeLoopLogo = require("@/assets/images/main-logo.png");
const emailMascotIcon = require("@/assets/images/login/email-mascot.png");
const naverIcon = require("@/assets/images/login/naver-symbol.png");
const googleIcon = require("@/assets/images/login/google-symbol.png");
const kakaoIcon = require("@/assets/images/login/kakao-symbol.png");

const SOCIAL_BUTTONS: SocialButtonConfig[] = [
  {
    provider: "naver",
    label: "네이버로 계속하기",
    icon: naverIcon,
    iconSize: 31,
    backgroundColor: "#03A94D",
    textColor: "#FFFFFF"
  },
  {
    provider: "google",
    label: "구글로 계속하기",
    icon: googleIcon,
    iconSize: 30,
    backgroundColor: "#FFFFFF",
    textColor: "#1F1F1F",
    borderColor: "#747775"
  },
  {
    provider: "kakao",
    label: "카카오로 계속하기",
    icon: kakaoIcon,
    iconSize: 31,
    backgroundColor: "#FEE500",
    textColor: "rgba(0, 0, 0, 0.85)"
  }
];

function UtilityToggle({ label, active, onPress }: UtilityToggleProps) {
  return (
    <Pressable
      style={styles.utilityToggle}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: active }}
      hitSlop={8}
    >
      <View style={[styles.utilityIndicator, active && styles.utilityIndicatorActive]}>
        {active ? <AuthCheckMark /> : null}
      </View>
      <Text style={styles.utilityLabel}>{label}</Text>
    </Pressable>
  );
}

function normalizeQueryParam(value?: string | string[]) {
  if (Array.isArray(value)) {
    return value[0]?.trim() ?? "";
  }

  return value?.trim() ?? "";
}

export default function LoginScreen() {
  const params = useLocalSearchParams<{
    redirectTo?: string | string[];
    mode?: string | string[];
    email?: string | string[];
    reset?: string | string[];
  }>();
  const { currentUser, isHydrating, signIn, signInWithApple, signInWithSocial } = useSession();
  const [email, setEmail] = useState(() => normalizeQueryParam(params.email));
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const passwordRef = useRef<TextInput>(null);
  const isEmailFormOpen = false;
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeAction, setActiveAction] = useState<"email" | "apple" | SocialProvider | null>(null);
  const [isAppleAuthAvailable, setIsAppleAuthAvailable] = useState(false);
  const postLoginHref = useMemo(() => resolvePostLoginHref(params.redirectTo), [params.redirectTo]);
  const navigation = useAuthNavigation();
  const loginMode = useMemo(() => normalizeQueryParam(params.mode), [params.mode]);
  const redirectTo = useMemo(() => normalizeQueryParam(params.redirectTo), [params.redirectTo]);
  const isPasswordResetDone = normalizeQueryParam(params.reset) === "done";
  const signupHref = useMemo<Href>(() => {
    return (redirectTo
      ? `/signup?redirectTo=${encodeURIComponent(redirectTo)}`
      : "/signup") as Href;
  }, [redirectTo]);
  const baseLoginHref = useMemo<Href>(() => {
    return (redirectTo ? `/login?redirectTo=${encodeURIComponent(redirectTo)}` : "/login") as Href;
  }, [redirectTo]);
  const emailLoginHref = useMemo<Href>(() => {
    return (redirectTo
      ? `/login?mode=email&redirectTo=${encodeURIComponent(redirectTo)}`
      : "/login?mode=email") as Href;
  }, [redirectTo]);

  function openForgotPassword() {
    const query = [
      email.trim() ? `email=${encodeURIComponent(email.trim())}` : "",
      redirectTo ? `redirectTo=${encodeURIComponent(redirectTo)}` : ""
    ]
      .filter(Boolean)
      .join("&");
    setError("");
    router.push((query ? `/forgot-password?${query}` : "/forgot-password") as Href);
  }

  function openLegalDocument(document: "privacy-policy" | "privacy-consent") {
    router.push({
      pathname: "/legal/[document]",
      params: { document }
    });
  }

  useEffect(() => {
    // 쌓인 로그인 화면이 모두 다시 그려지므로, 맨 위 화면만 갈 곳으로 보낸다
    if (!isHydrating && currentUser && isTopScreen(navigation)) {
      leaveAuthScreens(navigation, postLoginHref);
    }
  }, [currentUser, isHydrating, navigation, postLoginHref]);

  useEffect(() => {
    let cancelled = false;

    if (Platform.OS !== "ios") {
      setIsAppleAuthAvailable(false);
      return;
    }

    AppleAuthentication.isAvailableAsync()
      .then((available) => {
        if (!cancelled) {
          setIsAppleAuthAvailable(available);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsAppleAuthAvailable(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function formatAppleFullName(fullName: AppleAuthentication.AppleAuthenticationFullName | null) {
    if (!fullName) {
      return "";
    }

    return [
      fullName.givenName,
      fullName.middleName,
      fullName.familyName
    ]
      .filter((value): value is string => Boolean(value?.trim()))
      .join(" ")
      .trim();
  }

  async function handleLogin() {
    if (isSubmitting) return;
    if (!email.trim() || !password.trim()) {
      setError("이메일과 비밀번호를 입력해 주세요.");
      return;
    }

    try {
      setIsSubmitting(true);
      setActiveAction("email");
      setError("");
      await signIn({
        email: email.trim(),
        password,
        rememberMe
      });
      leaveAuthScreens(navigation, postLoginHref);
    } catch (caughtError) {
      setError(caughtError instanceof ApiError ? caughtError.message : "지금은 로그인을 진행할 수 없어요.");
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
    }
  }

  async function handleSocialLogin(provider: SocialProvider) {
    try {
      setIsSubmitting(true);
      setActiveAction(provider);
      setError("");
      const result = await signInWithSocial(provider);
      if (result.status === "logged_in") {
        leaveAuthScreens(navigation, postLoginHref);
        return;
      }

      if (result.status === "signup_required") {
        const nextHref = redirectTo
          ? `/social-signup?token=${encodeURIComponent(result.token)}&provider=${encodeURIComponent(result.provider ?? provider)}&redirectTo=${encodeURIComponent(redirectTo)}`
          : `/social-signup?token=${encodeURIComponent(result.token)}&provider=${encodeURIComponent(result.provider ?? provider)}`;
        router.push(nextHref as Href);
      }
    } catch (caughtError) {
      setError(
        caughtError instanceof ApiError ? caughtError.message : "소셜 로그인을 완료하지 못했어요."
      );
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
    }
  }

  async function handleAppleLogin() {
    try {
      setIsSubmitting(true);
      setActiveAction("apple");
      setError("");

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL
        ]
      });

      if (!credential.identityToken) {
        throw new Error("Apple 로그인 정보를 확인하지 못했어요.");
      }

      await signInWithApple({
        identityToken: credential.identityToken,
        email: credential.email,
        fullName: formatAppleFullName(credential.fullName)
      });
      leaveAuthScreens(navigation, postLoginHref);
    } catch (caughtError) {
      const errorCode = typeof caughtError === "object" && caughtError !== null
        ? (caughtError as { code?: string }).code
        : null;
      if (errorCode === "ERR_REQUEST_CANCELED") {
        return;
      }

      setError(caughtError instanceof ApiError ? caughtError.message : "Apple 로그인을 완료하지 못했어요.");
    } finally {
      setIsSubmitting(false);
      setActiveAction(null);
    }
  }

  if (isHydrating) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.loadingState}>
          <ActivityIndicator color={colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (loginMode === "email") {
    return (
      <SafeAreaView style={styles.safeArea} edges={AUTH_SAFE_AREA_EDGES}>
        <KeyboardFrame style={styles.keyboardFrame}>
          <ScrollView contentContainerStyle={styles.emailPageContent} keyboardShouldPersistTaps="handled">
            <View style={styles.emailPageHeader}>
              <AuthBackPill onPress={() => router.replace(baseLoginHref)} />
            </View>

            <View style={styles.emailPageHero}>
              <Text style={styles.emailPageTitle} accessibilityRole="header">
                이메일 로그인
              </Text>
            </View>

            <View style={styles.authSection}>
              <View style={styles.panel}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>이메일</Text>
                  <AppTextInput
                    style={styles.input}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    textContentType="username"
                    autoComplete="email"
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    placeholder="이메일을 입력해 주세요"
                    placeholderTextColor={colors.inkMute}
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>비밀번호</Text>
                  <AppTextInput
                    style={styles.input}
                    secureTextEntry
                    ref={passwordRef}
                    passwordToggleLabel="비밀번호"
                    textContentType="password"
                    autoComplete="password"
                    returnKeyType="done"
                    onSubmitEditing={handleLogin}
                    placeholder="비밀번호를 입력해 주세요"
                    placeholderTextColor={colors.inkMute}
                    value={password}
                    onChangeText={setPassword}
                  />
                </View>

                <View style={styles.utilityRow}>
                  <UtilityToggle
                    label="로그인 상태 유지"
                    active={rememberMe}
                    onPress={() => setRememberMe((current) => !current)}
                  />
                  <Pressable onPress={openForgotPassword} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.forgotPasswordLink}>비밀번호 찾기</Text>
                  </Pressable>
                </View>

                {isPasswordResetDone && !error ? (
                  <Text style={styles.noticeText}>비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.</Text>
                ) : null}
                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                <Pressable
                  style={[styles.formSubmitButton, isSubmitting && styles.disabledButton]}
                  onPress={() => void handleLogin()}
                  disabled={isSubmitting}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isSubmitting, busy: activeAction === "email" }}
                >
                  {activeAction === "email" ? (
                    <ActivityIndicator color={colors.onAccent} />
                  ) : (
                    <Text style={styles.formSubmitButtonText}>로그인하기</Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.legalLinksRow}>
                <Pressable onPress={() => openLegalDocument("privacy-policy")} accessibilityRole="link" hitSlop={10}>
                  <Text style={styles.legalLinkText}>개인정보처리방침</Text>
                </Pressable>
                <Text style={styles.legalLinkDivider}>·</Text>
                <Pressable onPress={() => openLegalDocument("privacy-consent")} accessibilityRole="link" hitSlop={10}>
                  <Text style={styles.legalLinkText}>개인정보 수집·이용</Text>
                </Pressable>
              </View>
            </View>
          </ScrollView>
        </KeyboardFrame>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={AUTH_SAFE_AREA_EDGES}>
      <KeyboardFrame style={styles.keyboardFrame}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.heroSection}>
            <View style={styles.heroCopy}>
              <Text style={styles.pageTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                쓰고, 고치고, 다시 쓰는 영어
              </Text>
            </View>

            <View style={styles.logoWrap}>
              <Image source={writeLoopLogo} style={styles.logoImage} resizeMode="contain" />
            </View>
          </View>

          <View style={styles.authSection}>
            <View style={styles.panel}>
              <View style={styles.buttonStack}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="로그인하기"
                  style={[
                    styles.authButton,
                    styles.emailEntryButton,
                    isSubmitting && styles.disabledButton
                  ]}
	                  onPress={() => {
	                    setError("");
	                    router.push(emailLoginHref);
	                  }}
	                  disabled={isSubmitting}
	                >
	                  <View style={styles.emailButtonIconWrap}>
	                    <Image source={emailMascotIcon} style={styles.emailButtonIcon} resizeMode="contain" />
	                  </View>
	                  <View style={styles.authButtonTextWrap}>
	                    <Text style={styles.emailEntryButtonText}>로그인하기</Text>
	                  </View>
	                  <View style={styles.emailButtonSpacer} />
	                </Pressable>

                {isEmailFormOpen ? (
                  <View style={styles.formCard}>
                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>이메일</Text>
                      <AppTextInput
                        style={styles.input}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        placeholder="이메일을 입력해 주세요"
                        placeholderTextColor={colors.inkMute}
                        value={email}
                        onChangeText={setEmail}
                      />
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>비밀번호</Text>
                      <AppTextInput
                        style={styles.input}
                        secureTextEntry
                        placeholder="비밀번호를 입력해 주세요"
                        placeholderTextColor={colors.inkMute}
                        value={password}
                        onChangeText={setPassword}
                      />
                    </View>

                    <View style={styles.utilityRow}>
                      <UtilityToggle
                        label="로그인 상태 유지"
                        active={rememberMe}
                        onPress={() => setRememberMe((current) => !current)}
                      />
                    </View>

                    {error ? <Text style={styles.errorText}>{error}</Text> : null}

                    <Pressable
                      style={[styles.formSubmitButton, isSubmitting && styles.disabledButton]}
                      onPress={() => void handleLogin()}
                      disabled={isSubmitting}
                    >
                      {activeAction === "email" ? (
                        <ActivityIndicator color={colors.onAccent} />
                      ) : (
                        <Text style={styles.formSubmitButtonText}>이메일로 로그인</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}

                {isAppleAuthAvailable ? (
                  <View style={[styles.appleButtonWrap, isSubmitting && styles.disabledButton]}>
                    <AppleAuthentication.AppleAuthenticationButton
                      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                      cornerRadius={22}
                      style={styles.appleButton}
                      onPress={() => {
                        if (!isSubmitting) {
                          void handleAppleLogin();
                        }
                      }}
                    />
                    {activeAction === "apple" ? (
                      <View style={styles.appleLoadingOverlay}>
                        <ActivityIndicator color="#FFFFFF" />
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {SOCIAL_BUTTONS.map((item) => (
                  <Pressable
                    key={item.provider}
                    style={[
                      styles.authButton,
                      styles.socialButton,
                      {
                        backgroundColor: item.backgroundColor,
                        borderColor: item.borderColor ?? item.backgroundColor
                      },
                      isSubmitting && styles.disabledButton
                    ]}
                    onPress={() => void handleSocialLogin(item.provider)}
                    disabled={isSubmitting}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                  >
                    <View style={[styles.socialButtonIconWrap, { backgroundColor: item.backgroundColor }]}>
                      <Image
                        source={item.icon}
                        style={[styles.socialButtonIcon, { width: item.iconSize, height: item.iconSize }]}
                        resizeMode="contain"
                      />
                    </View>
                    <View style={styles.authButtonTextWrap}>
                      {activeAction === item.provider ? (
                        <ActivityIndicator color={item.textColor} />
                      ) : (
                        <Text style={[styles.socialButtonText, { color: item.textColor }]}>{item.label}</Text>
                      )}
                    </View>
                    <View style={styles.socialButtonSpacer} />
                  </Pressable>
                ))}
              </View>

              {error && !isEmailFormOpen ? <Text style={styles.errorText}>{error}</Text> : null}

              <View style={styles.signupRow}>
                <Text style={styles.signupHint}>계정이 아직 없나요?</Text>
                <Pressable onPress={() => router.push(signupHref)} accessibilityRole="button" hitSlop={10}>
                  <Text style={styles.signupLink}>회원가입</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.legalLinksRow}>
              <Pressable onPress={() => openLegalDocument("privacy-policy")} accessibilityRole="link" hitSlop={10}>
                <Text style={styles.legalLinkText}>개인정보처리방침</Text>
              </Pressable>
              <Text style={styles.legalLinkDivider}>·</Text>
              <Pressable onPress={() => openLegalDocument("privacy-consent")} accessibilityRole="link" hitSlop={10}>
                <Text style={styles.legalLinkText}>개인정보 수집·이용</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardFrame>
    </SafeAreaView>
  );
}

// 모양은 공통 값(src/theme/loop-card.ts)과 인증 화면 공통 모양(auth-parts)을 쓴다.
// 소셜·Apple 버튼(authButton, socialButton*, appleButton*)은 각 회사 버튼 지침의 크기·모서리·색을 지키려고 값을 바꾸지 않는다.
const styles = StyleSheet.create({
  safeArea: authStyles.safeArea,
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  keyboardFrame: {
    flex: 1
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xxl + 8,
    gap: space.xl
  },
  emailPageContent: {
    flexGrow: 1,
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xxl + 8,
    gap: space.lg
  },
  heroSection: {
    alignItems: "center",
    gap: space.xs
  },
  logoWrap: {
    width: 240,
    height: 220,
    alignItems: "center",
    justifyContent: "center"
  },
  logoImage: {
    width: 224,
    height: 224
  },
  heroCopy: {
    width: 260,
    alignItems: "center"
  },
  pageTitle: {
    ...type.title,
    fontSize: 20,
    lineHeight: 26,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink,
    textAlign: "center"
  },
  emailPageHeader: {
    width: "100%",
    justifyContent: "center",
    alignItems: "flex-start"
  },
  emailPageHero: {
    alignItems: "flex-start",
    gap: space.sm
  },
  emailPageTitle: authStyles.pageTitle,
  emailPageDescription: authStyles.pageDescription,
  authSection: {
    gap: space.md
  },
  panel: authStyles.panel,
  buttonStack: {
    gap: space.md
  },
  // 소셜 버튼 모양(지침). 바꾸지 않는다
  authButton: {
    minHeight: 58,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18
  },
  authButtonTextWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  // 이메일 로그인은 앱의 주 버튼이라 주황 알약에 진갈색 테두리. 크기는 소셜 버튼 줄에 맞춘다
  emailEntryButton: {
    backgroundColor: colors.accent,
    borderColor: colors.line,
    borderWidth: lineWidth,
    borderRadius: radius.pill
  },
  emailButtonIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel
  },
  emailButtonIcon: {
    width: 30,
    height: 30
  },
  emailButtonSpacer: {
    width: 36,
    height: 36
  },
  emailEntryButtonText: { ...type.buttonLarge, color: colors.onAccent },
  formCard: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    padding: space.lg,
    gap: space.md
  },
  fieldGroup: authStyles.fieldGroup,
  fieldLabel: authStyles.fieldLabel,
  input: authStyles.input,
  utilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: space.xs
  },
  forgotPasswordLink: authStyles.textLink,
  noticeText: authStyles.noticeText,
  utilityToggle: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm
  },
  utilityIndicator: authStyles.checkbox,
  utilityIndicatorActive: authStyles.checkboxActive,
  utilityLabel: authStyles.checkboxLabel,
  errorText: authStyles.errorText,
  formSubmitButton: authStyles.primaryButton,
  formSubmitButtonText: authStyles.primaryButtonText,
  disabledButton: authStyles.disabledButton,
  socialButton: {
    gap: 14
  },
  socialButtonIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  socialButtonIcon: {
    width: 30,
    height: 30
  },
  socialButtonSpacer: {
    width: 36,
    height: 36
  },
  socialButtonText: {
    fontSize: 16,
    fontFamily: fontFamilyFor("900")
  },
  appleButtonWrap: {
    height: 58,
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: "#000000"
  },
  appleButton: {
    width: "100%",
    height: 58
  },
  appleLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.32)"
  },
  signupRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    paddingTop: 2
  },
  signupHint: { ...type.label, fontFamily: fontFamilyFor("500"), color: colors.inkSoft },
  signupLink: authStyles.textLink,
  legalLinksRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    paddingBottom: 2
  },
  legalLinkText: authStyles.legalLinkText,
  legalLinkDivider: authStyles.legalLinkDivider
});
