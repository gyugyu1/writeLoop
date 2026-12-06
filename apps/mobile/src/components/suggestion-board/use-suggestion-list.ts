import { useCallback, useEffect, useRef, useState } from "react";
import { getSuggestions } from "@/lib/api";
import { suggestionErrorMessage } from "@/lib/suggestion-board";
import type { SuggestionPost, SuggestionTab } from "@/lib/types";

export const SUGGESTION_PAGE_SIZE = 20;

export type TabListState = {
  items: SuggestionPost[];
  page: number;
  hasNext: boolean;
  /** 아직 불러오지 않음(idle), 처음 불러오는 중(loading), 불러옴(ready), 처음 불러오기 실패(error) */
  phase: "idle" | "loading" | "ready" | "error";
  refreshing: boolean;
  loadingMore: boolean;
  /** 처음 불러오기·새로고침·더 보기가 실패했을 때의 안내 */
  error: string;
  /** 다른 탭에서 바뀐 것이 있어, 이 탭을 다시 열 때 새로 불러온다 */
  stale: boolean;
};

const EMPTY: TabListState = { items: [], page: 0, hasNext: false, phase: "idle", refreshing: false, loadingMore: false, error: "", stale: false };
const TABS: SuggestionTab[] = ["best", "latest", "done"];

function initial(): Record<SuggestionTab, TabListState> {
  return { best: EMPTY, latest: EMPTY, done: EMPTY };
}

/**
 * 건의 게시판 세 탭의 목록 상태. 탭마다 따로 불러오고(처음·새로고침·더 보기), 늦게 온 응답은 버린다.
 * 글을 고치는 일(추천·삭제·숨기기)은 세 탭에 같은 글이 있으면 모두 맞춘다.
 */
export function useSuggestionList() {
  const [tab, setTabState] = useState<SuggestionTab>("best");
  const [lists, setLists] = useState(initial);
  const alive = useRef(true);
  // 탭마다 가장 나중에 시작한 불러오기 번호. 번호가 다르면 그 응답은 버린다
  const requests = useRef<Record<SuggestionTab, number>>({ best: 0, latest: 0, done: 0 });
  const listsRef = useRef(lists);
  listsRef.current = lists;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const patchTab = useCallback((target: SuggestionTab, patch: (state: TabListState) => TabListState) => {
    setLists((previous) => ({ ...previous, [target]: patch(previous[target]) }));
  }, []);

  /** 처음부터 불러온다. refresh면 보이는 글을 남긴 채 새로고침 표시만 켠다 */
  const load = useCallback(
    async (target: SuggestionTab, refresh = false) => {
      const id = ++requests.current[target];
      patchTab(target, (state) => ({
        ...state,
        phase: refresh && state.phase === "ready" ? "ready" : "loading",
        refreshing: refresh && state.phase === "ready",
        loadingMore: false,
        error: "",
        stale: false
      }));
      try {
        const page = await getSuggestions(target, 0, SUGGESTION_PAGE_SIZE);
        if (!alive.current || id !== requests.current[target]) return;
        patchTab(target, () => ({ ...EMPTY, items: page.items, page: page.page, hasNext: page.hasNext, phase: "ready" }));
      } catch (error) {
        if (!alive.current || id !== requests.current[target]) return;
        const message = suggestionErrorMessage(error, "건의 글을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
        // 이미 보이는 글이 있으면 그대로 두고 안내만 남긴다
        patchTab(target, (state) => ({
          ...state,
          phase: state.items.length > 0 || state.page > 0 ? "ready" : "error",
          refreshing: false,
          error: message
        }));
      }
    },
    [patchTab]
  );

  /** 다음 쪽을 불러와 뒤에 붙인다(같은 글 번호는 한 번만) */
  const loadMore = useCallback(
    async (target: SuggestionTab) => {
      const state = listsRef.current[target];
      if (state.phase !== "ready" || !state.hasNext || state.loadingMore || state.refreshing) return;
      const id = requests.current[target];
      patchTab(target, (current) => ({ ...current, loadingMore: true, error: "" }));
      try {
        const page = await getSuggestions(target, state.page + 1, SUGGESTION_PAGE_SIZE);
        if (!alive.current || id !== requests.current[target]) return;
        patchTab(target, (current) => {
          const seen = new Set(current.items.map((post) => post.id));
          return {
            ...current,
            items: [...current.items, ...page.items.filter((post) => !seen.has(post.id))],
            page: page.page,
            hasNext: page.hasNext,
            loadingMore: false
          };
        });
      } catch (error) {
        if (!alive.current || id !== requests.current[target]) return;
        patchTab(target, (current) => ({
          ...current,
          loadingMore: false,
          error: suggestionErrorMessage(error, "다음 글을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.")
        }));
      }
    },
    [patchTab]
  );

  /** 탭을 고른다. 아직 불러오지 않았거나 다른 탭에서 바뀐 탭이면 새로 불러온다 */
  const selectTab = useCallback(
    (next: SuggestionTab) => {
      setTabState(next);
      const state = listsRef.current[next];
      if (state.phase === "idle" || state.stale) void load(next, state.phase === "ready");
    },
    [load]
  );

  /** 세 탭에 있는 같은 글을 고친다 */
  const patchPost = useCallback((postId: number, patch: (post: SuggestionPost) => SuggestionPost) => {
    setLists((previous) => {
      const next = { ...previous };
      for (const key of TABS) {
        if (previous[key].items.some((post) => post.id === postId)) {
          next[key] = { ...previous[key], items: previous[key].items.map((post) => (post.id === postId ? patch(post) : post)) };
        }
      }
      return next;
    });
  }, []);

  /** 세 탭에서 글을 뺀다 */
  const removePost = useCallback((postId: number) => {
    setLists((previous) => {
      const next = { ...previous };
      for (const key of TABS) {
        if (previous[key].items.some((post) => post.id === postId)) {
          next[key] = { ...previous[key], items: previous[key].items.filter((post) => post.id !== postId) };
        }
      }
      return next;
    });
  }, []);

  /** 지금 탭 말고 이미 불러온 탭은 다음에 열 때 새로 불러오게 표시한다(순위·글 수가 바뀌었을 수 있다) */
  const markOthersStale = useCallback((current: SuggestionTab) => {
    setLists((previous) => {
      const next = { ...previous };
      for (const key of TABS) {
        if (key !== current && previous[key].phase !== "idle") next[key] = { ...previous[key], stale: true };
      }
      return next;
    });
  }, []);

  return { tab, state: lists[tab], lists, load, loadMore, selectTab, showTab: setTabState, patchPost, removePost, markOthersStale };
}
