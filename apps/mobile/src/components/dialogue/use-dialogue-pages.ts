import { useCallback, useMemo, useState } from "react";
import { paginateDialogue } from "@/lib/dialogue-pages";
import { useDialogueReveal } from "./typewriter";

/** 타자 중일 때 대화창을 누르면 부르는 화면 읽기 이름 */
export const SKIP_PAGE_LABEL = "대사 모두 보기";
/** 다음 페이지가 남았을 때 대화창을 누르면 부르는 화면 읽기 이름 */
export const NEXT_PAGE_LABEL = "다음 대사";

/**
 * 긴 NPC 대사를 페이지로 나눠 한 페이지씩 보여 주는 상태. lineKey(대사 하나)가 바뀌면 처음 페이지부터 다시 친다.
 * - 타자 중에 누르면(press) 이 페이지가 바로 다 보이고, 다 보인 뒤 다음 페이지가 남았으면(hasNext) ▼를 보이며 누르면 다음 페이지를 친다.
 * - 마지막 페이지까지 다 보이면(allDone) 누를 곳이 없고 선택지를 보인다.
 */
export function useDialoguePages(lineKey: string, en: string, ko: string | null | undefined) {
  const pages = useMemo(() => paginateDialogue(en, ko), [en, ko]);
  const [cursor, setCursor] = useState({ key: lineKey, page: 0 });
  const index = cursor.key === lineKey ? Math.min(cursor.page, pages.length - 1) : 0;
  const reveal = useDialogueReveal(`${lineKey}#${index}`);
  const isLast = index >= pages.length - 1;
  const hasNext = reveal.done && !isLast;
  const next = useCallback(() => setCursor({ key: lineKey, page: index + 1 }), [lineKey, index]);
  return {
    page: pages[index],
    /** 페이지를 새로 칠 때마다 달라지는 key(타자기를 처음부터 다시 친다) */
    pageKey: `${lineKey}:${index}`,
    index,
    count: pages.length,
    reveal,
    hasNext,
    allDone: reveal.done && isLast,
    /** 대화창을 눌렀을 때: 타자 중이면 바로 다 보이기, 다음 페이지가 있으면 넘기기, 아니면 없음 */
    onPress: reveal.done ? (hasNext ? next : undefined) : reveal.skip,
    pressLabel: reveal.done ? (hasNext ? NEXT_PAGE_LABEL : undefined) : SKIP_PAGE_LABEL
  };
}
