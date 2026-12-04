import { router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AdminFeedbackMetricsCard } from "@/components/admin-feedback-metrics-card";
import { AdminMetricsSection } from "@/components/admin/admin-metrics-section";
import { EmptyState } from "@/components/admin/admin-primitives";
import { AdminPromptsSection } from "@/components/admin/admin-prompts-section";
import { styles } from "@/components/admin/admin-styles";
import { useAdminMetrics } from "@/components/admin/use-admin-metrics";
import { useAdminPrompts } from "@/components/admin/use-admin-prompts";
import MobileScreenHeader from "@/components/mobile-screen-header";
import { useSession } from "@/lib/session";

export default function AdminScreen() {
  const { currentUser, isHydrating } = useSession();
  const isAdminReady = !isHydrating && Boolean(currentUser?.admin);

  const promptsController = useAdminPrompts(isAdminReady);
  const metricsController = useAdminMetrics(isAdminReady);
  const { prompts, isLoadingPrompts, loadPromptManagement } = promptsController;
  const { metrics, isLoadingMetrics, loadMetrics } = metricsController;
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await Promise.all([loadPromptManagement(), loadMetrics()]);
    setIsRefreshing(false);
  }, [loadMetrics, loadPromptManagement]);

  const isInitialLoading =
    currentUser?.admin &&
    !prompts.length &&
    !metrics &&
    (isLoadingPrompts || isLoadingMetrics);

  if (isHydrating || isInitialLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.screen}>
          <View style={styles.loadingState}>
            <ActivityIndicator color="#E38B12" />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            currentUser?.admin ? (
              <RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} />
            ) : undefined
          }
        >
          <MobileScreenHeader
            title="관리자 도구"
            leftAccessory={
              <Pressable
                style={styles.headerBackButton}
                onPress={() => router.replace("/me")}
                accessibilityRole="button"
                accessibilityLabel="내정보로 돌아가기"
              >
                <Text style={styles.headerBackIcon}>{"<"}</Text>
              </Pressable>
            }
            rightAccessory={
              <View style={styles.headerBadge}>
                <Text style={styles.headerBadgeText}>ADMIN</Text>
              </View>
            }
          />

          {!currentUser ? (
            <EmptyState
              title="로그인이 필요해요"
              body="관리자 화면은 로그인한 뒤에만 들어올 수 있어요."
              actionLabel="로그인하러 가기"
              onPress={() => router.replace("/login")}
            />
          ) : !currentUser.admin ? (
            <EmptyState
              title="관리자 권한이 필요해요"
              body="이 계정은 모바일 관리자 화면에 접근할 수 없어요."
              actionLabel="마이페이지로 돌아가기"
              onPress={() => router.replace("/me")}
            />
          ) : (
            <>
              <View style={styles.heroCard}>
                <Text style={styles.heroEyebrow}>MOBILE ADMIN</Text>
                <Text style={styles.heroTitle}>조회만 하던 화면을 편집형 관리자 도구로 확장했어요.</Text>
                <Text style={styles.heroBody}>
                  휴대폰에서 추천 성과를 확인하고, 바로 질문과 힌트를 생성하거나 수정할 수 있어요.
                </Text>
              </View>


              <AdminMetricsSection controller={metricsController} />

              <AdminFeedbackMetricsCard />

              <AdminPromptsSection controller={promptsController} />
            </>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
