import * as AppleAuthentication from "expo-apple-authentication";
import Constants from "expo-constants";
import { router, useLocalSearchParams } from "expo-router";
import { goToLobby } from "@/lib/lobby-navigation";
import { SymbolView } from "expo-symbols";
import { type ComponentProps, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardFrame } from "@/components/keyboard-frame";
import ConfirmSheet from "@/components/loop-card/confirm-sheet";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import PillButton from "@/components/loop-card/pill-button";
import { BackToLobbyButton } from "@/components/loop-card/round-icon-button";
import MobileScreenHeader from "@/components/mobile-screen-header";
import DevLobbyEntry from "@/components/lobby3d/dev-lobby-entry";
import { HomeGuideModal } from "@/components/home/home-guide-modal";
import FurnitureBuffStatus from "@/components/me/furniture-buff-status";
import { useFurnitureBuffsToday } from "@/components/me/use-furniture-buffs-today";
import { deleteAccount, updateProfile } from "@/lib/api";
import { requestHomeTutorialReplay } from "@/lib/home-tutorial";
import { useSession } from "@/lib/session";
import type { AuthUser } from "@/lib/types";
import { colors, inputLineFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { fontFamilyFor } from "@/theme/fonts";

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
  // 로비 '내정보' 메뉴의 '이용 안내'는 section=help로 열어 '도움말과 의견' 칸이 보이게 내려 준다
  const { section } = useLocalSearchParams<{ section?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const [helpCardY, setHelpCardY] = useState<number | null>(null);
  const scrolledToHelp = useRef(false);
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
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [isOpeningHomeTutorial, setIsOpeningHomeTutorial] = useState(false);
  const [homeTutorialError, setHomeTutorialError] = useState("");
  // 학습 가이드(옛 홈의 "가이드 보기")는 홈이 로비로 바뀐 뒤 여기서 연다.
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  // 오늘의 가구 버프(적용 중인 것만 가볍게 보인다). 읽지 못하면 조용히 감춘다
  const furnitureBuffs = useFurnitureBuffsToday(currentUser?.id ?? null);
  const refreshFurnitureBuffs = furnitureBuffs.refresh;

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
    refreshFurnitureBuffs();
    await refreshSession();
    setIsRefreshing(false);
  }, [refreshSession, refreshFurnitureBuffs]);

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

  useEffect(() => {
    if (section !== "help" || helpCardY === null || scrolledToHelp.current) return;
    scrolledToHelp.current = true;
    scrollRef.current?.scrollTo({ y: Math.max(0, helpCardY - space.lg), animated: false });
  }, [section, helpCardY]);

  async function handleSignOut() {
    try {
      setIsSigningOut(true);
      await signOut();
      router.replace("/");
    } finally {
      setIsSigningOut(false);
    }
  }

  function confirmSignOut() {
    setSignOutConfirmOpen(true);
  }

  async function handleReplayHomeTutorial() {
    try {
      setIsOpeningHomeTutorial(true);
      setHomeTutorialError("");
      await requestHomeTutorialReplay();
      goToLobby();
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
            <DevLobbyEntry />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <KeyboardFrame style={styles.keyboardFrame} androidOffset={insets.top}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />}
          >
            <MobileScreenHeader title="내정보" leftAccessory={<BackToLobbyButton />} />

            {!currentUser ? (
              <View style={styles.guestBlock}>
                <MascotBubble>
                  <Text style={styles.bubbleTitle}>로그인이 필요해요</Text>
                  <Text style={styles.bubbleBody}>
                    여기에서는 닉네임과 비밀번호를 바꾸고, 로그아웃이나 회원탈퇴를 할 수 있어요.
                  </Text>
                </MascotBubble>
                <PillButton
                  label="로그인하러 가기"
                  variant="primary"
                  size="large"
                  onPress={() => router.push("/login")}
                />
                <PillButton
                  label="의견·문제 보내기"
                  onPress={() =>
                    router.push({
                      pathname: "/support-feedback",
                      params: { source: "me_guest" }
                    } as never)
                  }
                />
                <LegalDocumentsCard />
              </View>
            ) : (
              <>
                <FurnitureBuffStatus buffs={furnitureBuffs.buffs} />

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>내 계정 정보</Text>
                  <View style={styles.infoList}>
                    <InfoRow label="이름" value={currentUser.displayName || "-"} />
                    <InfoRow label="이메일 주소" value={currentUser.email || "-"} stacked />
                    <InfoRow label="로그인 방식" value={loginMethodLabel} last />
                  </View>
                </View>

                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle}>계정 수정</Text>

                  <Field label="닉네임">
                    <AppTextInput
                      style={styles.input}
                      value={profileDisplayName}
                      onChangeText={setProfileDisplayName}
                      placeholder="닉네임을 입력해 주세요."
                      placeholderTextColor={colors.inkMute}
                      accessibilityLabel="닉네임"
                    />
                  </Field>

                  {isSocialAccount ? (
                    <View style={styles.noticeCard}>
                      <Text style={styles.noticeCardTitle}>소셜 로그인 계정</Text>
                      <Text style={styles.noticeCardBody}>
                        소셜 로그인 계정은 여기에서 비밀번호를 변경할 수 없어요.
                      </Text>
                    </View>
                  ) : (
                    <>
                      <Field label="현재 비밀번호">
                        <AppTextInput
                          style={styles.input}
                          secureTextEntry
                          autoCapitalize="none"
                          value={currentPassword}
                          onChangeText={setCurrentPassword}
                          placeholder="현재 비밀번호를 입력해 주세요."
                          placeholderTextColor={colors.inkMute}
                          accessibilityLabel="현재 비밀번호"
                        />
                      </Field>

                      <Field label="새 비밀번호">
                        <AppTextInput
                          style={styles.input}
                          secureTextEntry
                          autoCapitalize="none"
                          value={newPassword}
                          onChangeText={setNewPassword}
                          placeholder="새 비밀번호를 입력해 주세요."
                          placeholderTextColor={colors.inkMute}
                          accessibilityLabel="새 비밀번호"
                        />
                      </Field>

                      <Field label="새 비밀번호 확인">
                        <AppTextInput
                          style={styles.input}
                          secureTextEntry
                          autoCapitalize="none"
                          value={confirmNewPassword}
                          onChangeText={setConfirmNewPassword}
                          placeholder="새 비밀번호 다시 입력"
                          placeholderTextColor={colors.inkMute}
                          accessibilityLabel="새 비밀번호 확인"
                        />
                      </Field>
                    </>
                  )}

                  <PillButton
                    label="변경사항 저장"
                    variant="primary"
                    loading={isSavingProfile}
                    onPress={() => void handleSaveProfile()}
                  />

                  {profileNotice ? (
                    <Text style={styles.noticeText} accessibilityLiveRegion="polite">
                      {profileNotice}
                    </Text>
                  ) : null}
                  {profileError ? (
                    <Text style={styles.errorText} accessibilityLiveRegion="polite">
                      {profileError}
                    </Text>
                  ) : null}
                </View>

                <View
                  style={styles.sectionCard}
                  testID="me-help-section"
                  onLayout={(event) => setHelpCardY(event.nativeEvent.layout.y)}
                >
                  <Text style={styles.sectionTitle}>도움말과 의견</Text>
                  <Text style={styles.sectionBody}>
                    지금 생각나는 대로, 질문 답변, 영어일기를 홈 화면에서 차례로 다시 살펴볼 수 있어요.
                  </Text>
                  <View style={styles.menuList}>
                    <MenuRow
                      label="홈 사용법 다시 보기"
                      icon={{ ios: "play.circle", android: "play_circle", web: "play_circle" }}
                      busy={isOpeningHomeTutorial}
                      onPress={() => void handleReplayHomeTutorial()}
                    />
                    <MenuRow
                      label="학습 가이드"
                      icon={{ ios: "book", android: "menu_book", web: "menu_book" }}
                      onPress={() => setIsGuideOpen(true)}
                    />
                    <MenuRow
                      label="의견·문제 보내기"
                      hint="불편한 점이나 바라는 기능이 있나요?"
                      icon={{ ios: "envelope", android: "mail", web: "mail" }}
                      onPress={() =>
                        router.push({
                          pathname: "/support-feedback",
                          params: { source: "me" }
                        } as never)
                      }
                      last
                    />
                  </View>
                  {homeTutorialError ? <Text style={styles.errorText}>{homeTutorialError}</Text> : null}
                </View>

                <LegalDocumentsCard />

                {currentUser.admin ? (
                  <View style={styles.sectionCard}>
                    <Text style={styles.sectionTitle}>모바일 관리자 도구</Text>
                    <Text style={styles.sectionBody}>
                      추천 성과와 질문 현황을 휴대폰에서 바로 확인할 수 있어요.
                    </Text>
                    <PillButton label="열기" onPress={() => router.push("/admin")} style={styles.alignStart} />
                  </View>
                ) : null}

                <View style={styles.footerActionRow}>
                  <PillButton label="홈으로 이동" onPress={() => goToLobby()} style={styles.footerButton} />
                  <PillButton
                    label="로그아웃"
                    loading={isSigningOut}
                    onPress={confirmSignOut}
                    style={styles.footerButton}
                  />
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
                      style={({ pressed }) => [styles.dangerEntryButton, pressed && styles.pressed]}
                      onPress={() => {
                        setDeleteError("");
                        setIsDeleteFormOpen(true);
                      }}
                    >
                      <Text style={styles.dangerEntryButtonText}>계정 삭제 시작</Text>
                    </Pressable>
                  ) : (
                    <>
                      <Field label="확인 문구">
                        <AppTextInput
                          style={styles.input}
                          value={deleteConfirmationText}
                          onChangeText={setDeleteConfirmationText}
                          placeholder="확인 문구로 '탈퇴'를 입력해 주세요."
                          placeholderTextColor={colors.inkMute}
                          accessibilityLabel="확인 문구"
                        />
                      </Field>

                      {!isSocialAccount ? (
                        <Field label="현재 비밀번호">
                          <AppTextInput
                            style={styles.input}
                            secureTextEntry
                            autoCapitalize="none"
                            value={deletePassword}
                            onChangeText={setDeletePassword}
                            placeholder="현재 비밀번호를 입력해 주세요."
                            placeholderTextColor={colors.inkMute}
                            accessibilityLabel="계정 삭제용 현재 비밀번호"
                          />
                        </Field>
                      ) : (
                        <Text style={styles.dangerHelperText}>
                          소셜 로그인 계정은 현재 비밀번호 없이 계정을 삭제할 수 있어요.
                        </Text>
                      )}

                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ disabled: isDeletingAccount, busy: isDeletingAccount }}
                        style={({ pressed }) => [
                          styles.dangerButton,
                          isDeletingAccount && styles.disabledButton,
                          pressed && !isDeletingAccount && styles.pressed
                        ]}
                        onPress={() => void handleDeleteAccount()}
                        disabled={isDeletingAccount}
                      >
                        {isDeletingAccount ? (
                          <ActivityIndicator color={colors.onAccent} />
                        ) : (
                          <Text style={styles.dangerButtonText}>계정 영구 삭제</Text>
                        )}
                      </Pressable>

                      {deleteError ? (
                        <Text style={styles.errorText} accessibilityLiveRegion="polite">
                          {deleteError}
                        </Text>
                      ) : null}
                    </>
                  )}
                </View>
              </>
            )}

            <Text style={styles.appVersionText}>버전 {APP_VERSION}</Text>
            <DevLobbyEntry />
          </ScrollView>
        </KeyboardFrame>
      </View>
      <HomeGuideModal isGuideOpen={isGuideOpen} setIsGuideOpen={setIsGuideOpen} />
      <ConfirmSheet
        visible={signOutConfirmOpen}
        title="로그아웃할까요?"
        confirmLabel="로그아웃"
        onCancel={() => setSignOutConfirmOpen(false)}
        onConfirm={() => {
          setSignOutConfirmOpen(false);
          void handleSignOut();
        }}
        testID="sign-out-confirm"
      />
    </SafeAreaView>
  );
}

type SymbolName = ComponentProps<typeof SymbolView>["name"];

// 읽기만 하는 계정 정보 한 줄: 왼쪽 이름, 오른쪽 값.
// stacked는 이메일처럼 값이 길어 한 줄에 다 안 들어갈 수 있는 줄이다: 이름 아래에 값을 두고, 글자를 키워도 잘리지 않고 줄을 바꿔 도메인까지 다 보인다
function InfoRow({ label, value, last = false, stacked = false }: { label: string; value: string; last?: boolean; stacked?: boolean }) {
  return (
    <View style={[styles.infoRow, stacked && styles.infoRowStacked, !last && styles.rowDivider]}>
      <Text style={styles.infoLabel}>{label}</Text>
      {stacked ? (
        <Text style={styles.infoValueStacked}>{value}</Text>
      ) : (
        <Text style={styles.infoValue} numberOfLines={1}>
          {value}
        </Text>
      )}
    </View>
  );
}

// 쓰기 칸 하나: 라벨과 입력 칸
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

// 도움말 목록의 한 줄: 아이콘, 이름(과 설명), 오른쪽 화살표
/** 안내 문서(개인정보처리방침, 오픈소스 라이선스) 목록 */
function LegalDocumentsCard() {
  const open = (document: "privacy-policy" | "open-source-licenses") =>
    router.push({ pathname: "/legal/[document]", params: { document } });
  return (
    <View style={styles.sectionCard} testID="me-legal-section">
      <Text style={styles.sectionTitle}>안내 문서</Text>
      <View style={styles.menuList}>
        <MenuRow
          label="개인정보처리방침"
          icon={{ ios: "lock.shield", android: "shield", web: "shield" }}
          onPress={() => open("privacy-policy")}
        />
        <MenuRow
          label="오픈소스 라이선스"
          hint="앱 글꼴과 3D 모델의 저작권"
          icon={{ ios: "doc.text", android: "description", web: "description" }}
          onPress={() => open("open-source-licenses")}
          last
        />
      </View>
    </View>
  );
}

function MenuRow({
  label,
  hint,
  icon,
  busy = false,
  last = false,
  onPress
}: {
  label: string;
  hint?: string;
  icon: SymbolName;
  busy?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, !last && styles.rowDivider, pressed && styles.menuRowPressed]}
    >
      <SymbolView name={icon} size={20} weight="semibold" tintColor={colors.ink} />
      <View style={styles.menuCopy}>
        <Text style={styles.menuLabel}>{label}</Text>
        {hint ? <Text style={styles.menuHint}>{hint}</Text> : null}
      </View>
      {busy ? (
        <ActivityIndicator color={colors.ink} />
      ) : (
        <SymbolView
          name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
          size={16}
          weight="bold"
          tintColor={colors.inkSoft}
        />
      )}
    </Pressable>
  );
}

// 모양은 src/theme/loop-card.ts의 공통 값만 쓴다. 주황은 로그인하러 가기·변경사항 저장에만.
// 되돌릴 수 없는 계정 삭제는 맨 아래 따로 떼어 빨간 글자로 보인다.
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  screen: { flex: 1 },
  keyboardFrame: { flex: 1 },
  loadingState: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.lg },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    // 아래 탭바가 없어져, 기기 아래 막대(안전 영역)를 넉넉히 비운다
    paddingBottom: space.xxl * 2,
    gap: space.lg
  },
  pressed: { transform: [{ scale: 0.97 }] },
  guestBlock: { gap: space.md },
  bubbleTitle: { ...type.guide, color: colors.ink },
  bubbleBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  sectionCard: {
    backgroundColor: colors.panel,
    borderWidth: lineWidth,
    borderColor: colors.line,
    borderRadius: radius.panel,
    paddingVertical: space.lg,
    paddingHorizontal: space.lg,
    gap: space.md
  },
  sectionTitle: { ...type.title, fontSize: 18, lineHeight: 24, fontFamily: fontFamilyFor("800"), color: colors.ink },
  sectionBody: { ...type.body, fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  alignStart: { alignSelf: "flex-start" },
  infoList: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingHorizontal: space.lg
  },
  infoRow: {
    minHeight: minTouch,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md
  },
  infoRowStacked: { flexDirection: "column", alignItems: "stretch", justifyContent: "center", gap: 2, paddingVertical: space.sm },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.stampEmpty },
  infoLabel: { ...type.label, color: colors.inkSoft },
  infoValue: { ...type.body, fontSize: 15, color: colors.ink, fontFamily: fontFamilyFor("700"), flexShrink: 1, textAlign: "right" },
  infoValueStacked: { ...type.body, fontSize: 15, color: colors.ink, fontFamily: fontFamilyFor("700"), textAlign: "left" },
  fieldGroup: { gap: space.xs + 2 },
  fieldLabel: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  input: {
    ...inputLineFrame,
    ...type.body,
    minHeight: minTouch + 4,
    color: colors.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm
  },
  noticeCard: {
    gap: 2,
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    paddingVertical: space.md,
    paddingHorizontal: space.lg
  },
  noticeCardTitle: { ...type.label, color: colors.ink, fontFamily: fontFamilyFor("700") },
  noticeCardBody: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  noticeText: { ...type.label, color: colors.added },
  errorText: { ...type.label, fontFamily: fontFamilyFor("600"), color: colors.removed },
  menuList: {
    borderRadius: radius.field,
    backgroundColor: colors.sunken,
    overflow: "hidden"
  },
  menuRow: {
    minHeight: minTouch + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm
  },
  menuRowPressed: { backgroundColor: colors.ground },
  menuCopy: { flex: 1, gap: 2 },
  menuLabel: { ...type.button, color: colors.ink },
  menuHint: { ...type.caption, color: colors.inkMute },
  footerActionRow: { flexDirection: "row", gap: space.md },
  footerButton: { flex: 1 },
  dangerSection: {
    gap: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stampEmpty,
    paddingTop: space.lg
  },
  dangerHeader: { gap: space.xs },
  dangerTitle: { ...type.title, color: colors.removed },
  dangerDescription: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  dangerHelperText: { ...type.caption, fontSize: 14, lineHeight: 20, color: colors.inkSoft },
  dangerEntryButton: {
    alignSelf: "flex-start",
    minHeight: minTouch,
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.removed,
    backgroundColor: colors.panel,
    paddingHorizontal: space.xl
  },
  dangerEntryButtonText: { ...type.button, color: colors.removed },
  dangerButton: {
    minHeight: minTouch + 4,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.removed,
    paddingHorizontal: space.xl
  },
  dangerButtonText: { ...type.button, fontFamily: fontFamilyFor("800"), color: colors.onAccent },
  disabledButton: { opacity: 0.6 },
  appVersionText: { ...type.caption, color: colors.inkMute, textAlign: "center" }
});
