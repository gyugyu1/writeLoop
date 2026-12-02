import { router } from "expo-router";
import { Component, type PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { captureException } from "@/lib/sentry";
import { fontFamilyFor } from "@/theme/fonts";

type AppErrorFallbackProps = {
  retry: () => Promise<void>;
};

export function AppErrorFallback({ retry }: AppErrorFallbackProps) {
  async function recover(goHome = false) {
    try {
      await retry();
      if (goHome) {
        router.replace("/");
      }
    } catch {
      // 앱이 다시 열리는 중에는 라우터를 아직 쓸 수 없을 수 있다.
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.title}>잠시 문제가 생겼어요</Text>
        <Text style={styles.message}>화면을 다시 불러오거나 홈으로 돌아갈 수 있어요.</Text>
        <Pressable accessibilityRole="button" style={styles.primaryButton} onPress={() => void recover()}>
          <Text style={styles.primaryLabel}>다시 시도</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={() => void recover(true)}>
          <Text style={styles.secondaryLabel}>홈으로 돌아가기</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export class AppErrorBoundary extends Component<PropsWithChildren, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    captureException(error);
  }

  retry = () => new Promise<void>((resolve) => {
    this.setState({ hasError: false }, resolve);
  });

  render() {
    return this.state.hasError ? <AppErrorFallback retry={this.retry} /> : this.props.children;
  }
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: "#F7F1E8"
  },
  card: {
    width: "100%",
    maxWidth: 400,
    padding: 24,
    borderWidth: 1,
    borderColor: "#E7DBCD",
    borderRadius: 20,
    backgroundColor: "#FFFCF7",
    gap: 12
  },
  title: {
    color: "#2F241B",
    fontSize: 22,
    fontFamily: fontFamilyFor("700")
  },
  message: {
    color: "#57483C",
    fontSize: 16,
    fontFamily: fontFamilyFor("500"),
    marginBottom: 8
  },
  primaryButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#594433"
  },
  secondaryButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    padding: 12,
    borderWidth: 1,
    borderColor: "#DDCFC0",
    borderRadius: 12
  },
  primaryLabel: {
    color: "#FFFFFF",
    fontSize: 16,
    fontFamily: fontFamilyFor("700")
  },
  secondaryLabel: {
    color: "#594433",
    fontSize: 16,
    fontFamily: fontFamilyFor("700")
  }
});
