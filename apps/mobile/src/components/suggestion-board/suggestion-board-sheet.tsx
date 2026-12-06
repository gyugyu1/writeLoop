import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets, type EdgeInsets } from "react-native-safe-area-context";
import { KeyboardFrame } from "@/components/keyboard-frame";
import PillButton from "@/components/loop-card/pill-button";
import RoundIconButton, { BACK_ICON, SheetCloseButton } from "@/components/loop-card/round-icon-button";
import SheetModal from "@/components/sheet-modal";
import {
  blockSuggestionAuthor, createSuggestion, deleteSuggestion, hideSuggestion, reportSuggestion, toggleSuggestionUpvote
} from "@/lib/api";
import { SUGGESTION_BANNER, SUGGESTION_TABS, suggestionErrorMessage } from "@/lib/suggestion-board";
import type { SuggestionDraft, SuggestionPost, SuggestionReportReason, SuggestionTab } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import SuggestionCard from "./suggestion-card";
import SuggestionCompose from "./suggestion-compose";
import { ConfirmPanel, PostMenuPanel, ReportPanel, type MenuAction } from "./suggestion-panels";
import { useSuggestionList } from "./use-suggestion-list";

type Props = {
  visible: boolean;
  userId: number | null;
  onClose: () => void;
  /** 글을 쓰거나 지우거나 숨기거나 차단해 게시판 요약(마을 게시판의 새 소식 표시)이 달라졌을 수 있다 */
  onChanged?: () => void;
};

const EMPTY_DRAFT: SuggestionDraft = { title: "", content: "", anonymous: true };
const TOAST_MS = 2400;

/** 마을 시청 앞 건의 게시판 창. 로비 위로 올라오는 시트이고, 글쓰기는 같은 창 안에서 목록과 바꿔 보인다. */
export default function SuggestionBoardSheet({ visible, userId, onClose, onChanged }: Props) {
  // 창이 닫혀 있으면 아무것도 그리지 않는다(열 때마다 새로 불러오고, 쓰던 글·열린 판은 버린다)
  if (!visible || userId === null) return null;
  return <SuggestionBoardContent key={userId} onClose={onClose} onChanged={onChanged} />;
}

type Overlay =
  | { kind: "menu"; post: SuggestionPost }
  | { kind: "delete"; post: SuggestionPost }
  | { kind: "block"; post: SuggestionPost }
  | { kind: "report"; post: SuggestionPost };

type Notice = { id: number; message: string; error: boolean };

function SuggestionBoardContent({ onClose, onChanged }: Omit<Props, "visible" | "userId">) {
  const { tab, state, load, loadMore, selectTab, showTab, patchPost, removePost, markOthersStale } = useSuggestionList();
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<SuggestionDraft>(EMPTY_DRAFT);
  const [submitting, setSubmitting] = useState(false);
  const [composeError, setComposeError] = useState("");
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeId = useRef(0);
  const alive = useRef(true);
  // 추천 요청이 도는 글(같은 글을 연달아 눌러도 한 번에 하나만 보낸다)
  const upvoting = useRef(new Set<number>());
  const submittingRef = useRef(false);
  const busyRef = useRef(false);

  const notify = useCallback((message: string, error = false) => {
    if (!alive.current) return;
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice({ id: ++noticeId.current, message, error });
    noticeTimer.current = setTimeout(() => setNotice(null), error ? TOAST_MS + 600 : TOAST_MS);
  }, []);

  useEffect(() => {
    alive.current = true;
    void load("best");
    return () => {
      alive.current = false;
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  // 창이 열릴 때 한 번만 불러온다
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleUpvote = useCallback(
    async (post: SuggestionPost) => {
      if (post.isMine) {
        notify("내 글에는 추천할 수 없어요.");
        return;
      }
      if (upvoting.current.has(post.id)) return;
      upvoting.current.add(post.id);
      const before = { upvotedByMe: post.upvotedByMe, upvoteCount: post.upvoteCount };
      // 먼저 화면에 반영하고, 서버가 거절하면 되돌린다
      patchPost(post.id, (current) => ({
        ...current,
        upvotedByMe: !before.upvotedByMe,
        upvoteCount: Math.max(0, before.upvoteCount + (before.upvotedByMe ? -1 : 1))
      }));
      try {
        const result = await toggleSuggestionUpvote(post.id);
        if (alive.current) patchPost(post.id, (current) => ({ ...current, ...result }));
      } catch (error) {
        if (!alive.current) return;
        patchPost(post.id, (current) => ({ ...current, ...before }));
        notify(suggestionErrorMessage(error, "추천하지 못했어요. 잠시 후 다시 시도해 주세요."), true);
      } finally {
        upvoting.current.delete(post.id);
      }
    },
    [notify, patchPost]
  );

  const openMenu = useCallback((post: SuggestionPost) => setOverlay({ kind: "menu", post }), []);

  const handleMenuAction = (post: SuggestionPost, action: MenuAction) => {
    if (action === "report") {
      if (post.reportedByMe) {
        setOverlay(null);
        notify("이미 신고한 글이에요. 개발자가 확인할 거예요.");
        return;
      }
      setOverlay({ kind: "report", post });
    } else if (action === "delete") setOverlay({ kind: "delete", post });
    else if (action === "block") setOverlay({ kind: "block", post });
    else void runHide(post);
  };

  // 서버가 이미 사라진 글이라고 하면 목록에서도 뺀다
  const dropIfGone = (error: unknown, post: SuggestionPost) => {
    if ((error as { code?: unknown } | null)?.code === "SUGGESTION_NOT_FOUND") removePost(post.id);
  };

  /** 서버 요청 하나를 한 번에 하나씩만 보낸다. 끝나면 판을 닫는다 */
  const runAction = async (task: () => Promise<void>, failMessage: string, post: SuggestionPost) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    try {
      await task();
      return true;
    } catch (error) {
      if (alive.current) {
        dropIfGone(error, post);
        notify(suggestionErrorMessage(error, failMessage), true);
        setOverlay(null);
      }
      return false;
    } finally {
      busyRef.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const runHide = async (post: SuggestionPost) => {
    const ok = await runAction(() => hideSuggestion(post.id), "글을 숨기지 못했어요. 잠시 후 다시 시도해 주세요.", post);
    if (!ok || !alive.current) return;
    removePost(post.id);
    markOthersStale(tab);
    setOverlay(null);
    notify("이 글을 숨겼어요.");
    onChanged?.();
  };

  const runDelete = async (post: SuggestionPost) => {
    const ok = await runAction(() => deleteSuggestion(post.id), "글을 지우지 못했어요. 잠시 후 다시 시도해 주세요.", post);
    if (!ok || !alive.current) return;
    removePost(post.id);
    markOthersStale(tab);
    setOverlay(null);
    notify("글을 지웠어요.");
    onChanged?.();
  };

  const runBlock = async (post: SuggestionPost) => {
    const ok = await runAction(() => blockSuggestionAuthor(post.id), "작성자를 차단하지 못했어요. 잠시 후 다시 시도해 주세요.", post);
    if (!ok || !alive.current) return;
    // 같은 작성자의 다른 글은 어느 것인지 모르니(익명 포함) 이 글만 바로 빼고 지금 탭을 새로 불러온다. 다른 탭은 열 때 새로 불러온다
    removePost(post.id);
    markOthersStale(tab);
    setOverlay(null);
    notify("이 작성자의 글을 더 이상 보지 않아요.");
    void load(tab, true);
    onChanged?.();
  };

  const runReport = async (post: SuggestionPost, reason: SuggestionReportReason, detail: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await reportSuggestion(post.id, reason, detail);
      if (!alive.current) return;
      patchPost(post.id, (current) => ({ ...current, reportedByMe: true }));
      setOverlay(null);
      notify("신고했어요. 개발자가 확인할게요.");
    } catch (error) {
      if (!alive.current) return;
      if ((error as { code?: unknown } | null)?.code === "SUGGESTION_ALREADY_REPORTED") patchPost(post.id, (current) => ({ ...current, reportedByMe: true }));
      dropIfGone(error, post);
      setOverlay(null);
      notify(suggestionErrorMessage(error, "신고하지 못했어요. 잠시 후 다시 시도해 주세요."), true);
    } finally {
      busyRef.current = false;
      if (alive.current) setBusy(false);
    }
  };

  const submitDraft = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setComposeError("");
    try {
      await createSuggestion(draft);
      if (!alive.current) return;
      setDraft(EMPTY_DRAFT);
      setComposing(false);
      showTab("latest");
      // 방금 쓴 글이 맨 위에 보이게 최신 탭을 새로 불러온다(이미 불러온 탭이어도)
      void load("latest", true);
      markOthersStale("latest");
      notify("건의를 남겼어요. 읽어 줘서 고마워요!");
      onChanged?.();
    } catch (error) {
      if (alive.current) setComposeError(suggestionErrorMessage(error, "건의를 남기지 못했어요. 잠시 후 다시 시도해 주세요."));
    } finally {
      submittingRef.current = false;
      if (alive.current) setSubmitting(false);
    }
  };

  const closeCompose = () => {
    if (!submitting) setComposing(false);
  };

  // Android 뒤로 가기·iOS 닫기: 열린 판 → 글쓰기 → 창 순서로 한 단계씩 닫는다
  const handleBack = () => {
    if (overlay) setOverlay(null);
    else if (composing) closeCompose();
    else onClose();
  };

  const renderItem = useCallback(
    ({ item }: { item: SuggestionPost }) => <SuggestionCard post={item} onToggleUpvote={toggleUpvote} onOpenMenu={openMenu} />,
    [openMenu, toggleUpvote]
  );

  const banner = (
    <View style={styles.banner} testID="suggestion-banner">
      <Text style={styles.bannerText}>{SUGGESTION_BANNER}</Text>
    </View>
  );

  return (
    <SheetModal visible transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={handleBack}>
      <InsetsFrame>
        {(insets) => (
        <KeyboardFrame style={[styles.root, { paddingTop: insets.top + space.lg }]}>
          <Pressable accessible={false} importantForAccessibility="no" onPress={onClose} style={styles.backdrop} />
          <View accessibilityViewIsModal={overlay === null} testID="suggestion-board" style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
            {composing ? (
              <>
                <View style={styles.header}>
                  <RoundIconButton icon={BACK_ICON} accessibilityLabel="목록으로" onPress={closeCompose} />
                  <Text accessibilityRole="header" style={styles.heading}>건의 쓰기</Text>
                </View>
                <SuggestionCompose draft={draft} onChange={setDraft} submitting={submitting} error={composeError} onSubmit={() => void submitDraft()} />
              </>
            ) : (
              <>
                <View style={styles.header}>
                  <SheetCloseButton onPress={onClose} />
                  <Text accessibilityRole="header" style={styles.heading}>마을 건의 게시판</Text>
                  <PillButton label="글쓰기" onPress={() => setComposing(true)} style={styles.writeButton} />
                </View>
                <View accessibilityRole="tablist" style={styles.tabs}>
                  {SUGGESTION_TABS.map((option) => {
                    const selected = tab === option.id;
                    return (
                      <Pressable
                        key={option.id}
                        accessibilityRole="tab"
                        accessibilityLabel={option.label}
                        accessibilityState={{ selected }}
                        onPress={() => selectTab(option.id as SuggestionTab)}
                        style={[styles.tab, selected && styles.tabOn]}
                      >
                        <Text style={[styles.tabText, selected && styles.tabTextOn]}>{option.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <ListBody
                  tab={tab}
                  state={state}
                  header={banner}
                  renderItem={renderItem}
                  onRefresh={() => void load(tab, true)}
                  onRetry={() => void load(tab)}
                  onEnd={() => void loadMore(tab)}
                />
              </>
            )}
            {notice ? (
              <View pointerEvents="none" style={[styles.noticeLayer, { bottom: Math.max(insets.bottom, space.lg) + space.xxl }]}>
                <View
                  key={notice.id}
                  testID="suggestion-notice"
                  accessible
                  accessibilityRole={notice.error ? "alert" : "text"}
                  accessibilityLiveRegion="polite"
                  style={[styles.notice, notice.error && styles.noticeError]}
                >
                  <Text style={[styles.noticeText, notice.error && styles.noticeTextError]}>{notice.message}</Text>
                </View>
              </View>
            ) : null}
          </View>

          {overlay?.kind === "menu" ? (
            <PostMenuPanel post={overlay.post} onClose={() => setOverlay(null)} onSelect={(action) => handleMenuAction(overlay.post, action)} />
          ) : null}
          {overlay?.kind === "delete" ? (
            <ConfirmPanel title="내 글을 지울까요?" message="지운 글은 되돌릴 수 없어요. 오늘 남길 수 있는 글 수는 그대로예요." confirmLabel="지우기"
              busy={busy} onCancel={() => setOverlay(null)} onConfirm={() => void runDelete(overlay.post)} />
          ) : null}
          {overlay?.kind === "block" ? (
            <ConfirmPanel title="이 작성자를 차단할까요?" message="이 작성자가 쓴 글이 지금부터 내 화면에서 모두 사라져요. 익명으로 쓴 글도 같아요." confirmLabel="차단하기"
              busy={busy} onCancel={() => setOverlay(null)} onConfirm={() => void runBlock(overlay.post)} />
          ) : null}
          {overlay?.kind === "report" ? (
            <ReportPanel busy={busy} onCancel={() => setOverlay(null)} onSubmit={(reason, detail) => void runReport(overlay.post, reason, detail)} />
          ) : null}
        </KeyboardFrame>
        )}
      </InsetsFrame>
    </SheetModal>
  );
}

/** 시트 창 안(SafeAreaProvider 아래)에서 안전 영역을 읽어 넘긴다 */
function InsetsFrame({ children }: { children: (insets: EdgeInsets) => React.ReactElement }) {
  return children(useSafeAreaInsets());
}

const EMPTY_TEXT: Record<SuggestionTab, { title: string; body: string }> = {
  best: { title: "아직 베스트 건의가 없어요", body: "추천을 받은 건의가 이곳에 모여요. 마음에 드는 건의에 추천을 눌러 보세요." },
  latest: { title: "아직 남겨진 건의가 없어요", body: "마을에 바라는 점을 가장 먼저 남겨 보세요." },
  done: { title: "아직 반영된 건의가 없어요", body: "개발자가 반영한 건의가 이곳에 모여요." }
};

function ListBody({ tab, state, header, renderItem, onRefresh, onRetry, onEnd }: {
  tab: SuggestionTab;
  state: ReturnType<typeof useSuggestionList>["state"];
  header: React.ReactElement;
  renderItem: ({ item }: { item: SuggestionPost }) => React.ReactElement;
  onRefresh: () => void;
  onRetry: () => void;
  onEnd: () => void;
}) {
  const initialLoading = state.phase === "idle" || state.phase === "loading";
  return (
    <FlatList
      key={tab}
      testID="suggestion-list"
      data={state.phase === "ready" ? state.items : []}
      keyExtractor={(item) => String(item.id)}
      renderItem={renderItem}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={header}
      ListHeaderComponentStyle={styles.listHeader}
      contentContainerStyle={styles.listContent}
      keyboardShouldPersistTaps="handled"
      onEndReached={onEnd}
      onEndReachedThreshold={0.4}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} />}
      ListEmptyComponent={
        initialLoading ? (
          <ActivityIndicator accessibilityLabel="건의 글 불러오는 중" color={colors.ink} style={styles.loading} />
        ) : state.phase === "error" ? (
          <View style={styles.empty}>
            <Text accessibilityLiveRegion="polite" style={styles.emptyError}>{state.error}</Text>
            <PillButton label="다시 불러오기" onPress={onRetry} />
          </View>
        ) : (
          <View style={styles.empty} testID={`suggestion-empty-${tab}`}>
            <Text style={styles.emptyTitle}>{EMPTY_TEXT[tab].title}</Text>
            <Text style={styles.emptyBody}>{EMPTY_TEXT[tab].body}</Text>
          </View>
        )
      }
      ListFooterComponent={
        state.loadingMore ? (
          <ActivityIndicator accessibilityLabel="다음 글 불러오는 중" color={colors.ink} style={styles.loading} />
        ) : state.phase === "ready" && state.error ? (
          <View style={styles.empty}>
            <Text accessibilityLiveRegion="polite" style={styles.emptyError}>{state.error}</Text>
            <PillButton label={state.hasNext ? "다시 불러오기" : "새로고침"} onPress={state.hasNext ? onEnd : onRefresh} />
          </View>
        ) : null
      }
    />
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheet: {
    flex: 1,
    backgroundColor: colors.panel,
    borderColor: colors.line,
    borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
    paddingTop: space.lg,
    paddingHorizontal: space.lg,
    gap: space.md
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: space.md },
  heading: { ...type.guide, color: colors.ink, flex: 1, flexShrink: 1 },
  writeButton: { paddingHorizontal: space.lg },
  tabs: { flexDirection: "row", backgroundColor: colors.sunken, borderRadius: radius.pill, padding: space.xs },
  tab: { flex: 1, minHeight: minTouch - space.sm, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: colors.ink },
  tabText: { ...type.button, color: colors.inkSoft },
  tabTextOn: { color: colors.panel },
  banner: { backgroundColor: colors.highlight, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg },
  bannerText: { ...type.label, fontFamily: fontFamilyFor("500"), color: colors.ink },
  listHeader: { paddingBottom: space.md },
  listContent: { paddingBottom: space.xl, flexGrow: 1 },
  separator: { height: space.md },
  loading: { paddingVertical: space.xl },
  empty: { alignItems: "center", gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
  emptyTitle: { ...type.guide, color: colors.ink, textAlign: "center" },
  emptyBody: { ...type.body, color: colors.inkSoft, textAlign: "center" },
  emptyError: { ...type.label, color: colors.removed, textAlign: "center" },
  noticeLayer: { position: "absolute", left: space.lg, right: space.lg, alignItems: "center", zIndex: 20 },
  notice: { borderRadius: radius.field, borderWidth: lineWidth, borderColor: colors.line, backgroundColor: colors.panel, paddingVertical: space.md, paddingHorizontal: space.lg, maxWidth: 420 },
  noticeError: { borderColor: colors.removed },
  noticeText: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.ink, textAlign: "center" },
  noticeTextError: { color: colors.removed }
});
