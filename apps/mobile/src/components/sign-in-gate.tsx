import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { buildLoginHref } from "@/lib/login-redirect";
import { useSession } from "@/lib/session";
import { colors } from "@/theme/loop-card";

type RouteParams = Record<string, string | string[] | undefined>;

/** 로그인 뒤 돌아올 경로. 비어 있는 값은 빼고, 여러 값이면 첫 값만 쓴다 */
export function buildReturnPath(path: string, params?: RouteParams) {
  const query = new URLSearchParams();
  for (const [key, raw] of Object.entries(params ?? {})) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value !== "") {
      query.set(key, value);
    }
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

/**
 * 모바일 앱은 로그인해야 쓸 수 있다(2026-11-30 사용자 결정: 모바일에서 게스트 쓰기를 없앰. 웹과 서버의 게스트 기능은 그대로).
 * 쓰기 화면(연습·완료·영어일기·지금 영어로)은 이 문으로 감싼다. 로비(src/app/index.tsx)처럼 세션을 불러오는 동안은 기다리고,
 * 로그인한 사용자가 없으면 로그인 화면으로 보낸다. 로그인한 뒤에는 원래 가려던 곳(returnPath)으로 돌아온다.
 */
export default function SignInGate({ returnPath, children }: { returnPath: string; children: ReactNode }) {
  const { currentUser, isHydrating } = useSession();

  if (isHydrating) {
    return (
      <View style={styles.loading} accessibilityLabel="불러오는 중">
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!currentUser) {
    return <Redirect href={buildLoginHref(returnPath)} />;
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.ground }
});
