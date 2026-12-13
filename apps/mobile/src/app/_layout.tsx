import { trackLearningFunnelEvent } from "@/lib/analytics";
import { startSessionNotifications } from "@/lib/notification-session";
import { getFeaturedDailyPrompt } from "@/lib/api";
import { getIncompleteLoop } from "@/lib/incomplete-loop";
import { NotificationOwnerContext } from "@/lib/notification-owner";
import { currentOwner, isCurrentOwner } from "@/lib/storage-owner";
import { resolveDraftRoute, resolveLearningRoute, resolveQuestionList, resolveNotificationRoute } from "@/lib/notification-routes";
import { NavigationContainerRefContext } from "@react-navigation/native";
import { isLoaded, useFonts } from "expo-font";
import { fontFiles } from "@/theme/fonts";
import { ToastHost } from "@/components/toast";
import { LoginPromptHost } from "@/components/login-prompt";
import { router, Stack, type Href } from "expo-router";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { useContext, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "@/lib/session";
import AppUpdateNotice from "@/components/app-update-notice";
import { AppOverlayStatusProvider } from "@/lib/app-overlay-status";
import { ReportArrivalProvider } from "@/lib/report-arrival";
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

function SessionNotifications() {
  const navigation = useContext(NavigationContainerRefContext);
  const owner = useContext(NotificationOwnerContext);
  const { currentUser, sessionCheckFailed } = useSession();
  const cachedOwner = currentUser ? currentOwner() : null;
  const handledResponses = useRef(new Set<string>());
  useEffect(() => owner ? startSessionNotifications(owner) : undefined, [owner]);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    function open(response: Notifications.NotificationResponse | null) {
      if (!active || !response || (owner === undefined && !sessionCheckFailed)) return;
      const request = response.notification.request;
      const key = JSON.stringify([request.identifier, response.notification.date, response.actionIdentifier]);
      if (handledResponses.current.has(key)) return;
      handledResponses.current.add(key);
      Notifications.clearLastNotificationResponse();
      const call = ++sequence;
      const data = request.content.data;
      const legacyId = /^now-next-day-reflection:(\d+):/.exec(request.identifier);
      const userId = data?.ownerId ?? (legacyId ? Number(legacyId[1]) : undefined);
      if (owner === null) return;
      const routeOwner = sessionCheckFailed ? cachedOwner : owner;
      if (!routeOwner || ((sessionCheckFailed || userId !== undefined) && routeOwner.userId !== userId)) return;
      function navigate(route: Href | null) {
        if (!route || !active || call !== sequence || (routeOwner && !isCurrentOwner(routeOwner))) return;
        const pathname = typeof route === "string" ? route : route.pathname;
        if (navigation?.getCurrentRoute()?.name === pathname.slice(1)) router.navigate(route);
        else router.push(route);
        trackLearningFunnelEvent("NOTIFICATION_TAPPED", pathname === "/now" ? "NOW" : "QUESTION");
      }
      const route = resolveNotificationRoute(data?.route);
      if (route) navigate(route);
      else if (sessionCheckFailed) {
        if (data?.kind === "draft") void getIncompleteLoop().then(resolveDraftRoute).then(navigate).catch(() => {});
      } else if (userId === routeOwner.userId) {
        void resolveLearningRoute(data?.kind, getFeaturedDailyPrompt, getIncompleteLoop)
          .then(navigate).catch(() => resolveQuestionList().then(navigate));
      }
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    open(Notifications.getLastNotificationResponse());
    return () => { active = false; subscription.remove(); };
  }, [navigation, owner, cachedOwner, sessionCheckFailed]);
  return null;
}

function ReadyLayout() {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {
      // The native splash can already be gone during fast refresh.
    });
  }, []);

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <SessionProvider>
          <SessionNotifications />
          <AppOverlayStatusProvider>
            <StatusBar style="dark" />
            <AppUpdateNotice />
            <ReportArrivalProvider>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: {
                    backgroundColor: "#F7F1E8"
                  }
                }}
              />
            </ReportArrivalProvider>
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
