import { fontFamilyFor } from "@/theme/fonts";
import { colors, inputFrame, lineWidth, minTouch } from "@/theme/loop-card";
import AppTextInput from "@/components/app-text-input";
import * as AppleAuthentication from "expo-apple-authentication";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardFrame } from "@/components/keyboard-frame";
import MobileNavBar, { MOBILE_NAV_BOTTOM_SPACING, useMobileNavBottomSpacing } from "@/components/mobile-nav-bar";
import MobileScreenHeader from "@/components/mobile-screen-header";
import { HomeGuideModal } from "@/components/home/home-guide-modal";
import { deleteAccount, updateProfile } from "@/lib/api";
import { requestHomeTutorialReplay } from "@/lib/home-tutorial";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";

const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

function getLoginMethodLabel(user: AuthUser) {
  switch ((user.socialProvider ?? "").trim().toUpperCase()) {
    case "NAVER":
      return "네이버";
    case "GOOGLE":
      return "구글";
    case "KAKAO":
      return "카카오";
    case "APPLE":
      return "Apple";
    default:
      return "이메일 로그인";
  }
}

export default function MeScreen() {
  const { currentUser, isHydrating, refreshSession, setSessionUser, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const navBottomSpacing = useMobileNavBottomSpacing(28);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [profileDisplayName, setProfileDisplayName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [profileError, setProfileError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isDeleteFormOpen, setIsDeleteFormOpen] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isOpeningHomeTutorial, setIsOpeningHomeTutorial] = useState(false);
  const [homeTutorialError, setHomeTutorialError] = useState("");
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  useEffect(() => {
    setProfileDisplayName(currentUser?.displayName ?? "");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setDeleteConfirmationText("");
    setDeletePassword("");
    setDeleteError("");
    setIsDeleteFormOpen(false);

    if (!currentUser) {
      setProfileNotice("");
      setProfileError("");
    }
  }, [currentUser]);

  const loginMethodLabel = useMemo(
    () => (currentUser ? getLoginMethodLabel(currentUser) : "-"),
    [currentUser]
  );
  const isSocialAccount = Boolean(currentUser?.socialProvider);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await refreshSession();
    setIsRefreshing(false);
  }, [refreshSession]);

  async function handleSaveProfile() {
    if (!currentUser) {
      return;
    }

    if (!profileDisplayName.trim()) {
      setProfileError("이름을 입력해 주세요.");
      setProfileNotice("");
      return;
    }

    const wantsPasswordChange =
      Boolean(currentPassword.trim()) ||
      Boolean(newPassword.trim()) ||
      Boolean(confirmNewPassword.trim());

    if (wantsPasswordChange) {
      if (isSocialAccount) {
        setProfileError("소셜 로그인 계정은 비밀번호를 변경할 수 없어요.");
        setProfileNotice("");
        return;
      }

      if (!currentPassword.trim() || !newPassword.trim() || !confirmNewPassword.trim()) {
        setProfileError("비밀번호를 바꾸려면 현재 비밀번호와 새 비밀번호를 모두 입력해 주세요.");
        setProfileNotice("");
        return;
      }

      if (newPassword !== confirmNewPassword) {
        setProfileError("새 비밀번호와 확인 비밀번호가 서로 달라요.");
        setProfileNotice("");
        return;
      }
    }

    try {
      setIsSavingProfile(true);
      setProfileError("");
      setProfileNotice("");

      const updatedUser = await updateProfile({
        displayName: profileDisplayName.trim(),
        currentPassword: currentPassword.trim() || undefined,
        newPassword: newPassword.trim() || undefined
      });

      setSessionUser(updatedUser);
      setProfileDisplayName(updatedUser.displayName);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setProfileNotice("변경사항을 저장했어요.");
    } catch (caughtError) {
      setProfileError(
        caughtError instanceof Error ? caughtError.message : "프로필 설정을 저장하지 못했어요."
      );
      setProfileNotice("");
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleSignOut() {
    try {
      setIsSigningOut(true);
      await signOut();
      router.replace("/");
    } finally {
      setIsSigningOut(false);
    }
  }

  async function handleReplayHomeTutorial() {
    try {
      setIsOpeningHomeTutorial(true);
      setHomeTutorialError("");
      await requestHomeTutorialReplay();
      router.replace("/");
    } catch {
      setHomeTutorialError("홈 사용법을 준비하지 못했어요. 잠시 후 다시 시도해 주세요.");
      setIsOpeningHomeTutorial(false);
    }
  }

  async function handleDeleteAccount() {
    if (!currentUser) {
      return;
    }

    if (deleteConfirmationText.trim() !== "탈퇴") {
      setDeleteError("계정을 삭제하려면 확인 문구로 '탈퇴'를 입력해 주세요.");
      return;
    }

    if (!isSocialAccount && !deletePassword.trim()) {
      setDeleteError("계정을 삭제하려면 현재 비밀번호를 입력해 주세요.");
      return;
    }

    try {
      setIsDeletingAccount(true);
      setDeleteError("");

      // Apple 로그인 계정은 Apple 확인을 한 번 더 받아, 서버가 Apple 토큰을 해지한 뒤 탈퇴하게 한다.
      let appleAuthorizationCode: string | undefined;
      const isAppleAccount = (currentUser.socialProvider ?? "").trim().toUpperCase() === "APPLE";
      if (isAppleAccount && Platform.OS === "ios" && (await AppleAuthentication.isAvailableAsync())) {
        try {
          const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
          appleAuthorizationCode = credential.authorizationCode ?? undefined;
        } catch (appleError) {
          const errorCode = typeof appleError === "object" && appleError !== null
            ? (appleError as { code?: string }).code
            : null;
          setDeleteError(
            errorCode === "ERR_REQUEST_CANCELED"
              ? "Apple 확인을 취소해서 탈퇴하지 않았어요."
              : "Apple 확인을 완료하지 못했어요. 잠시 후 다시 시도해 주세요."
          );
          return;
        }
      }

      await deleteAccount({
        confirmationText: deleteConfirmationText.trim(),
        currentPassword: deletePassword.trim() || undefined,
        appleAuthorizationCode
      });

      await signOut();
      router.replace("/");
    } catch (caughtError) {
      setDeleteError(
        caughtError instanceof Error ? caughtError.message : "계정을 삭제하지 못했어요."
      );
    } finally {
      setIsDeletingAccount(false);
    }
  }

  if (isHydrating) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.screen}>
          <View style={styles.loadingState}>
            <ActivityIndicator color={colors.accent} />
          </View>
          <MobileNavBar activeTab="me" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <KeyboardFrame style={styles.keyboardFrame} androidOffset={insets.top}>
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: navBottomSpacing }]}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />}
          >
            <MobileScreenHeader title="계정 설정" />

            {!currentUser ? (
              <>
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>로그인이 필요해요</Text>
                  <Text style={styles.sectionBody}>
                    여기에서는 닉네임과 비밀번호를 바꾸고, 로그아웃이나 회원탈퇴를 할 수 있어요.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    style={styles.primaryButton}
                    onPress={() => router.push("/login")}
                  >
                    <Text style={styles.primaryButtonText}>로그인하러 가기</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: "/support-feedback",
                        params: { source: "me_guest" }
                      } as never)
                    }
                    style={styles.supportButton}
                  >
                    <Text style={styles.supportButtonText}>의견·문제 보내기</Text>
                  </Pressable>
                </View>
                <LegalDocumentsCard />
              </>
            ) : (
              <>
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>내 계정 정보</Text>

                  <View style={styles.infoField}>
                    <Text style={styles.infoLabel}>이름</Text>
                    <View style={styles.infoValueBox}>
                      <Text style={styles.infoValue}>{currentUser.displayName || "-"}</Text>
                    </View>
                  </View>

                  <View style={styles.infoField}>
                    <Text style={styles.infoLabel}>이메일 주소</Text>
                    <View style={styles.infoValueBox}>
                      <Text style={styles.infoValue}>{currentUser.email || "-"}</Text>
                    </View>
                  </View>

                  <View style={styles.infoField}>
                    <Text style={styles.infoLabel}>로그인 방식</Text>
                    <View style={styles.infoValueBox}>
                      <Text style={styles.infoValue}>{loginMethodLabel}</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>계정 수정</Text>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>닉네임</Text>
                    <AppTextInput
                      style={styles.input}
                      value={profileDisplayName}
                      onChangeText={setProfileDisplayName}
                      placeholder="닉네임을 입력해 주세요."
                      placeholderTextColor={colors.stampEmpty}
                    />
                  </View>

                  {isSocialAccount ? (
                    <View style={styles.noticeCard}>
                      <Text style={styles.noticeCardTitle}>소셜 로그인 계정</Text>
                      <Text style={styles.noticeCardBody}>
                        소셜 로그인 계정은 여기에서 비밀번호를 변경할 수 없어요.
                      </Text>
                    </View>
                  ) : (
                    <>
                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>현재 비밀번호</Text>
                        <AppTextInput
                          style={styles.input}
                          secureTextEntry
                          autoCapitalize="none"
                          value={currentPassword}
                          onChangeText={setCurrentPassword}
                          placeholder="현재 비밀번호를 입력해 주세요."
                          placeholderTextColor={colors.stampEmpty}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>새 비밀번호</Text>
                        <AppTextInput
                          style={styles.input}
                          secureTextEntry
                          autoCapitalize="none"
                          value={newPassword}
                          onChangeText={setNewPassword}
                          placeholder="새 비밀번호를 입력해 주세요."
                          placeholderTextColor={colors.stampEmpty}
                        />
                      </View>

                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>새 비밀번호 확인</Text>
                        <AppTextInput
                          style={styles.input}
                          secureTextEntry
                          autoCapitalize="none"
                          value={confirmNewPassword}
                          onChangeText={setConfirmNewPassword}
                          placeholder="새 비밀번호를 한 번 더 입력해 주세요."
                          placeholderTextColor={colors.stampEmpty}
                        />
                      </View>
                    </>
                  )}

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isSavingProfile, busy: isSavingProfile }}
                    style={[styles.primaryButton, isSavingProfile && styles.disabledButton]}
                    onPress={() => void handleSaveProfile()}
                    disabled={isSavingProfile}
                  >
                    {isSavingProfile ? (
                      <ActivityIndicator color={colors.ink} />
                    ) : (
                      <Text style={styles.primaryButtonText}>변경사항 저장</Text>
                    )}
                  </Pressable>

                  {profileNotice ? <Text style={styles.noticeText}>{profileNotice}</Text> : null}
                  {profileError ? <Text style={styles.errorText}>{profileError}</Text> : null}
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>도움말과 의견</Text>
                  <Text style={styles.sectionBody}>
                    지금 영어로, 질문 답변, 영어일기를 홈 화면에서 차례로 다시 살펴볼 수 있어요.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={isOpeningHomeTutorial}
                    onPress={() => void handleReplayHomeTutorial()}
                    style={[styles.supportButton, isOpeningHomeTutorial && styles.disabledButton]}
                  >
                    {isOpeningHomeTutorial ? (
                      <ActivityIndicator color={colors.ink} />
                    ) : (
                      <Text style={styles.supportButtonText}>홈 사용법 다시 보기</Text>
                    )}
                  </Pressable>
                  {homeTutorialError ? <Text style={styles.errorText}>{homeTutorialError}</Text> : null}
                  <Pressable accessibilityRole="button" onPress={() => setIsGuideOpen(true)} style={styles.supportButton}>
                    <Text style={styles.supportButtonText}>학습 가이드</Text>
                  </Pressable>
                  <View style={styles.supportDivider} />
                  <Text style={styles.supportLead}>불편한 점이나 바라는 기능이 있나요?</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      router.push({
                        pathname: "/support-feedback",
                        params: { source: "me" }
                      } as never)
                    }
                    style={styles.supportButton}
                  >
                    <Text style={styles.supportButtonText}>의견·문제 보내기</Text>
                  </Pressable>
                </View>

                <LegalDocumentsCard />

                {currentUser.admin ? (
                  <View style={styles.adminEntryCard}>
                    <View style={styles.adminEntryCopy}>
                      <Text style={styles.adminEntryTitle}>모바일 관리자 도구</Text>
                      <Text style={styles.adminEntryBody}>
                        추천 성과와 질문 현황을 휴대폰에서 바로 확인할 수 있어요.
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.adminEntryButton}
                      onPress={() => router.push("/admin")}
                    >
                      <Text style={styles.adminEntryButtonText}>열기</Text>
                    </Pressable>
                  </View>
                ) : null}

                <View style={styles.footerActionRow}>
                  <Pressable
                    accessibilityRole="button"
                    style={[styles.footerButton, styles.footerGhostButton]}
                    onPress={() => router.replace("/")}
                  >
                    <Text style={styles.footerGhostButtonText}>홈으로 이동</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: isSigningOut, busy: isSigningOut }}
                    style={[
                      styles.footerButton,
                      styles.footerPrimaryButton,
                      isSigningOut && styles.disabledButton
                    ]}
                    onPress={() => void handleSignOut()}
                    disabled={isSigningOut}
                  >
                    {isSigningOut ? (
                      <ActivityIndicator color={colors.ink} />
                    ) : (
                      <Text style={styles.footerPrimaryButtonText}>로그아웃</Text>
                    )}
                  </Pressable>
                </View>

                <View style={styles.dangerSection}>
                  <View style={styles.dangerHeader}>
                    <Text style={styles.dangerTitle}>계정 삭제</Text>
                    <Text style={styles.dangerDescription}>
                      계정과 저장된 학습 기록을 삭제하려면 여기에서 바로 시작할 수 있어요.
                    </Text>
                  </View>

                  {!isDeleteFormOpen ? (
                    <Pressable
                      accessibilityRole="button"
                      style={styles.dangerEntryButton}
                      onPress={() => {
                        setDeleteError("");
                        setIsDeleteFormOpen(true);
                      }}
                    >
                      <Text style={styles.dangerEntryButtonText}>계정 삭제 시작</Text>
                    </Pressable>
                  ) : (
                    <>
                      <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>확인 문구</Text>
                        <AppTextInput
                          style={styles.input}
                          value={deleteConfirmationText}
                          onChangeText={setDeleteConfirmationText}
                          placeholder="확인 문구로 '탈퇴'를 입력해 주세요."
                          placeholderTextColor={colors.stampEmpty}
                        />
                      </View>

                      {!isSocialAccount ? (
                        <View style={styles.fieldGroup}>
                          <Text style={styles.fieldLabel}>현재 비밀번호</Text>
                          <AppTextInput
                            style={styles.input}
                            secureTextEntry
                            autoCapitalize="none"
                            value={deletePassword}
                            onChangeText={setDeletePassword}
                            placeholder="현재 비밀번호를 입력해 주세요."
                            placeholderTextColor={colors.stampEmpty}
                          />
                        </View>
                      ) : (
                        <Text style={styles.dangerHelperText}>
                          소셜 로그인 계정은 현재 비밀번호 없이 계정을 삭제할 수 있어요.
                        </Text>
                      )}

                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isDeletingAccount, busy: isDeletingAccount }}
                        style={[styles.dangerButton, isDeletingAccount && styles.disabledButton]}
                        onPress={() => void handleDeleteAccount()}
                        disabled={isDeletingAccount}
                      >
                        {isDeletingAccount ? (
                          <ActivityIndicator color={colors.removed} />
                        ) : (
                          <Text style={styles.dangerButtonText}>계정 영구 삭제</Text>
                        )}
                      </Pressable>

                      {deleteError ? <Text style={styles.errorText}>{deleteError}</Text> : null}
                    </>
                  )}
                </View>
              </>
            )}

            <Text style={styles.appVersionText}>버전 {APP_VERSION}</Text>
          </ScrollView>
        </KeyboardFrame>

        <MobileNavBar activeTab="me" />
      </View>
      <HomeGuideModal isGuideOpen={isGuideOpen} setIsGuideOpen={setIsGuideOpen} />
    </SafeAreaView>
  );
}

function LegalDocumentsCard() {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle} accessibilityRole="header">안내 문서</Text>
      {([
        ["privacy-policy", "개인정보처리방침"],
        ["open-source-licenses", "오픈소스 라이선스"]
      ] as const).map(([document, title]) => (
        <Pressable
          key={document}
          accessibilityRole="button"
          style={styles.documentRow}
          onPress={() => router.push({ pathname: "/legal/[document]", params: { document } })}
        >
          <Text style={styles.documentLink}>{title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  documentRow: {
    minHeight: minTouch,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: inputFrame.borderRadius,
    backgroundColor: colors.sunken
  },
  documentLink: { fontFamily: fontFamilyFor("700"), fontSize: 16, color: colors.ink, textDecorationLine: "underline" },
  safeArea: {
    flex: 1,
    backgroundColor: colors.ground
  },
  screen: {
    flex: 1
  },
  keyboardFrame: {
    flex: 1
  },
  loadingState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: MOBILE_NAV_BOTTOM_SPACING + 24,
    gap: 18
  },
  sectionCard: {
    backgroundColor: colors.panel,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingVertical: 22,
    borderWidth: lineWidth,
    borderColor: colors.line,
    gap: 14,
    shadowColor: colors.line,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 2
  },
  sectionTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  sectionBody: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 15,
    lineHeight: 23,
    color: colors.inkSoft
  },
  infoField: {
    gap: 8
  },
  infoLabel: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.inkSoft
  },
  infoValueBox: {
    borderRadius: 18,
    backgroundColor: colors.sunken,
    paddingHorizontal: 16,
    paddingVertical: 14
  },
  infoValue: {
    fontSize: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  fieldGroup: {
    gap: 8
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  input: {
    ...inputFrame,
    paddingHorizontal: 16,
    paddingVertical: 15,
    fontFamily: fontFamilyFor("500"),
    fontSize: 16,
    color: colors.ink
  },
  // 계정 수정 판 안의 묶음이라 선 없이 가라앉은 면으로 나눈다(판 안에 판을 넣지 않는다)
  noticeCard: {
    borderRadius: 18,
    backgroundColor: colors.sunken,
    padding: 16,
    gap: 6
  },
  noticeCardTitle: {
    fontSize: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  noticeCardBody: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft
  },
  primaryButton: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingVertical: 16,
    backgroundColor: colors.accent,
    borderWidth: lineWidth,
    borderColor: colors.line,
    minHeight: 52
  },
  primaryButtonText: {
    fontSize: 19,
    fontFamily: fontFamilyFor("800"),
    color: colors.onAccent
  },
  supportDivider: {
    height: 1,
    marginVertical: 2,
    backgroundColor: colors.sunken
  },
  supportLead: {
    fontSize: 14,
    lineHeight: 21,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkSoft
  },
  supportButton: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: lineWidth,
    borderColor: colors.line,
    paddingVertical: 15,
    backgroundColor: colors.panel
  },
  supportButtonText: {
    fontSize: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  disabledButton: {
    opacity: 0.72
  },
  noticeText: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink
  },
  errorText: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 20,
    color: colors.removed
  },
  adminEntryCard: {
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingVertical: 20,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    gap: 14
  },
  adminEntryCopy: {
    gap: 6
  },
  adminEntryTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  adminEntryBody: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft
  },
  adminEntryButton: {
    minHeight: 44,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    backgroundColor: colors.highlight,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  adminEntryButtonText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  footerActionRow: {
    flexDirection: "row",
    gap: 12
  },
  footerButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    minHeight: 52,
    paddingVertical: 12
  },
  footerGhostButton: {
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  footerGhostButtonText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  footerPrimaryButton: {
    backgroundColor: colors.highlight,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  footerPrimaryButtonText: {
    fontSize: 15,
    fontFamily: fontFamilyFor("800"),
    color: colors.ink
  },
  dangerSection: {
    width: "100%",
    alignItems: "stretch",
    gap: 12,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: 20,
    backgroundColor: colors.panel,
    paddingHorizontal: 18,
    paddingVertical: 18
  },
  dangerHeader: {
    gap: 6
  },
  dangerTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: fontFamilyFor("800"),
    color: colors.removed
  },
  dangerDescription: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft
  },
  dangerEntryButton: {
    minHeight: 44,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.paper,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  dangerEntryButtonText: {
    fontSize: 14,
    fontFamily: fontFamilyFor("800"),
    color: colors.removed
  },
  dangerHelperText: {
    fontFamily: fontFamilyFor("500"),
    fontSize: 14,
    lineHeight: 21,
    color: colors.inkSoft
  },
  dangerButton: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    paddingVertical: 16,
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line
  },
  dangerButtonText: {
    fontSize: 16,
    fontFamily: fontFamilyFor("800"),
    color: colors.removed
  },
  appVersionText: {
    alignSelf: "center",
    marginTop: 2,
    fontSize: 12,
    fontFamily: fontFamilyFor("700"),
    color: colors.inkMute
  }
});
