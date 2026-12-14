import { useEffect, useState } from "react";

export const DESKTOP_QUERY = "(min-width: 960px)";

function matches(query: string) {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

/** 화면 폭에 따라 한 가지 배치만 그린다(모바일·데스크톱 마크업이 겹치지 않게). */
export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => matches(DESKTOP_QUERY));

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return desktop;
}
