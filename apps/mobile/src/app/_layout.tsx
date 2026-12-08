import { isLoaded, useFonts } from "expo-font";
import { DefaultTheme, ThemeProvider } from "@react-navigation/native";
import { router, Stack, type ErrorBoundaryProps } from "expo-router";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider } from "@/lib/session";
import { AppErrorBoundary, AppErrorFallback } from "@/components/app-error-boundary";
import AppUpdateNotice from "@/components/app-update-notice";
import OfflineBanner from "@/components/offline-banner";
import { LoginPromptHost } from "@/components/login-prompt";
import { ToastHost } from "@/components/toast";
import { afterNextPaint, LobbyStartupReady, type LobbyStartup } from "@/components/launch-loading";
import { AppOverlayStatusProvider } from "@/lib/app-overlay-status";
import { resolveNotificationRoute } from "@/lib/notification-routes";
import { captureException, initSentry, wrapWithSentry } from "@/lib/sentry";
import { fontFiles } from "@/theme/fonts";
import { colors } from "@/theme/loop-card";

const navigationTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.ground } };

initSentry();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false
  })
});

// 앱 글꼴(theme/fonts.ts)을 불러올 때까지 스플래시를 남긴다. 글꼴 없이 그린 글자는 다시 그릴 때까지 기기 글꼴로 남기 때문이다.
void SplashScreen.preventAutoHideAsync().catch(() => {
  // The native splash can already be gone during fast refresh.
});

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  return <AppErrorFallback retry={retry} />;
}

function RootLayout() {
  const [embedded] = useState(() => Platform.OS !== "web" && Object.keys(fontFiles).every((family) => isLoaded(family)));
  return embedded ? <ReadyLayout /> : <FontFallback />;
}

function FontFallback() {
  const [fontsLoaded, fontError] = useFonts(fontFiles);
  // 글꼴을 읽지 못하면 기기 글꼴로라도 앱을 연다
  return fontsLoaded || fontError != null ? <ReadyLayout /> : null;
}

function ReadyLayout() {
  const [lobbyReady, setLobbyReady] = useState<LobbyStartup | null>(null);

  useEffect(() => {
    let active = true;
    let cancelPaint: (() => void) | undefined;
    void SplashScreen.hideAsync().catch(() => {
      // The native splash can already be gone during fast refresh.
    }).then(() => {
      if (!active) return;
      cancelPaint = afterNextPaint(() => {
        try {
          // preloadLobbyModels는 텍스처 로더를 등록한 다음 첫 모델을 요청한다.
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const { preloadLobbyModels, preloadVillageModels } = require("@/components/lobby3d/lobby3d-preload") as typeof import("@/components/lobby3d/lobby3d-preload");
          preloadLobbyModels();
          setLobbyReady({ preloadVillageModels });
        } catch (error) {
          captureException(error);
          setLobbyReady({});
        }
      });
    });
    return () => {
      active = false;
      cancelPaint?.();
    };
  }, []);

  useEffect(() => {
    // 화면 묶음(Stack)을 그린 뒤에야 이동할 수 있다
    let lastWeeklyId: string | undefined;
    const openResponse = (response: Notifications.NotificationResponse, coldStart = false) => {
      const route = resolveNotificationRoute(response.notification.request.content.data?.route);
      if (!route) return;
      if (typeof route === "object" && route.pathname === "/") {
        const id = response.notification.request.identifier;
        if (lastWeeklyId === id && id) return;
        lastWeeklyId = id;
        router.navigate(route);
        Notifications.clearLastNotificationResponse();
      } else {
        router.push(route);
        if (coldStart) Notifications.clearLastNotificationResponse();
      }
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(openResponse);

    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse) openResponse(lastResponse, true);

    return () => {
      subscription.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <View style={styles.root}>
          <SessionProvider>
            <AppOverlayStatusProvider>
              <StatusBar style="dark" />
              <AppUpdateNotice />
              <LobbyStartupReady.Provider value={lobbyReady}>
                <ThemeProvider value={navigationTheme}>
                  <Stack screenOptions={{ headerShown: false, contentStyle: styles.screen }} />
                </ThemeProvider>
              </LobbyStartupReady.Provider>
              <OfflineBanner />
              <ToastHost />
              <LoginPromptHost />
            </AppOverlayStatusProvider>
          </SessionProvider>
        </View>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.ground
  },
  screen: { backgroundColor: colors.ground }
});

export default wrapWithSentry(RootLayout);
