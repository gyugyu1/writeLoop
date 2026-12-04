import { useFocusEffect } from "@react-navigation/native";
import { router, type Href } from "expo-router";
import { useCallback, useRef } from "react";
import { getAppearance } from "@/lib/api";
import { readForHome } from "@/lib/api/home-read-cache";
import { setPlayerAppearance } from "@/lib/lobby3d/appearance";

/**
 * 홈이 보일 때마다 외모를 불러와 플레이어에 입힌다. 처음 고르기가 필요하면(새 계정, 외모를 고른 적 없는 계정) 고르기 화면을 연다.
 * 손님·로그아웃이면 기본 외모다. 계정이 바뀌거나 홈을 떠난 뒤 늦게 온 응답은 버린다.
 */
export function useAppearanceSync(userId: string | number | null): void {
  const request = useRef(0);
  useFocusEffect(
    useCallback(() => {
      request.current += 1;
      const mine = request.current;
      if (userId === null) {
        setPlayerAppearance(null);
        return;
      }
      // 부르기 자체가 던져도(함수가 없는 시험 환경 등) 지금 외모 그대로 홈을 쓴다
      Promise.resolve()
        .then(() => readForHome("appearance", getAppearance))
        .then((appearance) => {
          if (mine !== request.current || !appearance) return;
          setPlayerAppearance(appearance.look);
          if (appearance.needsFirstPick) router.push("/appearance-setup" as Href);
        })
        .catch(() => undefined);
      // 홈이 포커스를 잃거나 사라지면 이 요청은 버린다(늦게 온 응답이 다른 화면 위에 고르기 화면을 띄우지 않게)
      return () => {
        if (request.current === mine) request.current += 1;
      };
    }, [userId])
  );
}
