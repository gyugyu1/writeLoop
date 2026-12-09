import { resolveNotificationRoute } from "@/lib/notification-routes";
import { NavigationContainerRefContext } from "@react-navigation/native";
import { isLoaded, useFonts } from "expo-font";
import { fontFiles } from "@/theme/fonts";
import { ToastHost } from "@/components/toast";
import { LoginPromptHost } from "@/components/login-prompt";
import { router, Stack } from "expo-router";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { useContext, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider } from "@/lib/session";
import AppUpdateNotice from "@/components/app-update-notice";
import { AppOverlayStatusProvider } from "@/lib/app-overlay-status";
import { initSentry, wrapWithSentry } from "@/lib/sentry";

initSentry();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false
  })
});

void SplashScreen.preventAutoHideAsync().catch(() => {
  // The native splash can already be gone during fast refresh.
});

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
  const navigation = useContext(NavigationContainerRefContext);
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {
      // The native splash can already be gone during fast refresh.
    });
  }, []);

  useEffect(() => {
    function openNotification(raw: unknown) {
      const route = resolveNotificationRoute(raw);
      if (!route) return false;
      if (navigation?.getCurrentRoute()?.name === "now") {
        router.navigate(route);
      } else {
        router.push(route);
      }
      return true;
    }

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      openNotification(response.notification.request.content.data?.route);
    });

    const lastResponse = Notifications.getLastNotificationResponse();
    if (openNotification(lastResponse?.notification.request.content.data?.route)) {
      Notifications.clearLastNotificationResponse();
    }

    return () => {
      subscription.remove();
    };
  }, [navigation]);

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <SessionProvider>
          <AppOverlayStatusProvider>
            <StatusBar style="dark" />
            <AppUpdateNotice />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: {
                  backgroundColor: "#F7F1E8"
                }
              }}
            />
            <ToastHost />
            <LoginPromptHost />
          </AppOverlayStatusProvider>
        </SessionProvider>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F7F1E8"
  }
});

export default wrapWithSentry(RootLayout);
