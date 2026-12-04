import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PostcardExpression } from "@/components/home/postcard-expression";
import { useNpcSavedExpressions } from "@/components/home/use-npc-saved-expressions";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { NpcFriendshipGauge } from "@/components/npc-mission-conversation";
import { TranslationToggle } from "@/components/translation-toggle";
import { EPISODE_DAYS } from "@/lib/npc-friendship";
import type { VillageNotebook, VillageNotebookNeighbor, VillageNotebookPostcard, VillageNotebookStamp } from "@/lib/types";
import { postcardDateLabel, postcardSender } from "@/lib/village-postcard";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { useVillageNotebook } from "./use-village-notebook";

type NotebookTab = "neighbors" | "stamps" | "postcards";
const TABS: { key: NotebookTab; label: string }[] = [
  { key: "neighbors", label: "이웃 도감" },
  { key: "stamps", label: "우표북" },
  { key: "postcards", label: "받은 엽서함" }
];

/** 도감·우표북이 늘 같은 순서로 보이게 하는 이웃 순서(서버 순서와 같다). 모르는 이웃은 뒤에 둔다 */
const NEIGHBOR_ORDER = ["oliver", "hazel", "arthur", "chloe", "leo", "celine"];
const orderOf = (id: string) => {
  const index = NEIGHBOR_ORDER.indexOf(id);
  return index < 0 ? NEIGHBOR_ORDER.length : index;
};
const byNeighborOrder = <T,>(items: T[], idOf: (item: T) => string) =>
  [...items].sort((left, right) => orderOf(idOf(left)) - orderOf(idOf(right)));

type PanelProps = {
  userId: number;
  /** 머리 줄의 닫기 버튼. 엽서 창 안에서는 엽서로 돌아가고, 기록 화면에서는 수첩 창을 닫는다 */
  onClose: () => void;
  closeLabel?: string;
  /** 수동 수령 응답으로 알게 된 룹 잔액. 지갑을 이 값으로 한 번 바꾼다 */
  onBalance?: (balance: number) => void;
  /** 처음 보일 탭 */
  initialTab?: NotebookTab;
};

/** 마을 이웃 수첩 한 장: 이웃 도감 · 우표북 · 받은 엽서함 세 탭. 시트 창 안에 놓는다(창을 새로 열지 않는다). */
export default function VillageNotebookPanel({ userId, onClose, onBalance, initialTab = "neighbors" }: PanelProps) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<NotebookTab>(initialTab);
  const state = useVillageNotebook(userId, onBalance);
  const saves = useNpcSavedExpressions(userId, "VILLAGE_POSTCARD");
  const { notebook, loading, error } = state;

  return (
    <View accessibilityViewIsModal testID="village-notebook"
      style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
      <View style={sheetHeaderRow}>
        <SheetCloseButton onPress={onClose} />
        <Text style={styles.heading} accessibilityRole="header">이웃 수첩</Text>
      </View>
      <View style={styles.tabRow} accessibilityRole="tablist">
        {TABS.map(({ key, label }) => {
          const active = tab === key;
          return (
            <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }}
              style={[styles.tabButton, active && styles.tabButtonActive]} onPress={() => setTab(key)}>
              <Text numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView testID="village-notebook-scroll" contentContainerStyle={styles.content}>
        {loading && !notebook ? <ActivityIndicator accessibilityLabel="이웃 수첩 불러오는 중" color={colors.ink} /> : null}
        {!notebook && error ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
            <PillButton label="다시 불러오기" onPress={() => void state.reload()} />
          </>
        ) : null}
        {notebook && tab === "neighbors" ? <NeighborsSection neighbors={notebook.neighbors} /> : null}
        {notebook && tab === "stamps" ? (
          <StampsSection stamps={notebook.stamps} claiming={state.claiming} claimError={state.claimError}
            claimed={state.claimed} onClaim={() => void state.claim()} />
        ) : null}
        {notebook && tab === "postcards" ? (
          <PostcardsSection postcards={notebook.postcards} saves={saves} />
        ) : null}
      </ScrollView>
    </View>
  );
}

function NeighborsSection({ neighbors }: { neighbors: VillageNotebook["neighbors"] }) {
  return (
    <View style={styles.list} testID="notebook-neighbors">
      {byNeighborOrder(neighbors, (neighbor) => neighbor.id).map((neighbor) => (
        <NeighborCard key={neighbor.id} neighbor={neighbor} />
      ))}
    </View>
  );
}

function NeighborCard({ neighbor }: { neighbor: VillageNotebookNeighbor }) {
  const { friendship } = neighbor;
  return (
    <View style={styles.card} testID={`notebook-neighbor-${neighbor.id}`}>
      <Text accessibilityRole="header" style={styles.cardTitle}>{neighbor.nameKo} · {neighbor.roleKo}</Text>
      {neighbor.introKo ? <Text style={styles.body}>{neighbor.introKo}</Text> : null}
      {friendship ? <NpcFriendshipGauge friendship={{ ...friendship, gainedPoints: 0, leveledUp: false }} /> : null}
      {neighbor.hasDialogue ? (
        <Text style={styles.detail}>
          미션 클리어 {neighbor.clearedMissionCount}회 · 실전 활용 {neighbor.practicedExpressionCount}회
        </Text>
      ) : null}
      {neighbor.episodes.map((episode) => {
        const days = Math.min(EPISODE_DAYS, Math.max(0, episode.clearedDays));
        return (
          <View key={episode.key} style={styles.episode}>
            <View style={styles.episodeRow}>
              <Text style={styles.episodeTitle}>📖 {episode.titleKo}</Text>
              <Text accessibilityLabel={`${EPISODE_DAYS}일 중 ${days}일째`} style={styles.dayBadge}>Day {days}/{EPISODE_DAYS}</Text>
            </View>
            {episode.completed ? <Text style={styles.completeBadge}>에피소드 완주!</Text> : null}
          </View>
        );
      })}
      <Text style={styles.detail}>
        개봉한 엽서 {neighbor.openedPostcardCount}통{neighbor.stampCollected ? " · 우표 수집 완료" : ""}
      </Text>
    </View>
  );
}

type StampsProps = {
  stamps: VillageNotebook["stamps"];
  claiming: boolean;
  claimError: string;
  claimed: { earned: number } | null;
  onClaim: () => void;
};

function StampsSection({ stamps, claiming, claimError, claimed, onClaim }: StampsProps) {
  const canClaim = stamps.completed && !stamps.rewardClaimed;
  return (
    <View style={styles.list} testID="notebook-stamps">
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.cardTitle}>
          우표 {stamps.collectedCount}/{stamps.totalCount}
        </Text>
        {stamps.completed ? (
          <Text testID="notebook-stamp-complete-badge" style={styles.completeBadge}>🎖 우표북 완성</Text>
        ) : (
          <Text style={styles.detail}>
            6명 이웃의 엽서를 모두 열면 우표북이 완성되고 +{stamps.rewardPoints}룹을 받아요.
          </Text>
        )}
        {claimed ? (
          <View accessibilityLiveRegion="polite" testID="notebook-claim-banner" style={styles.reward}>
            <Text style={styles.rewardText}>+{claimed.earned}룹 쌓였어요!</Text>
            <Text style={styles.detail}>우표 6종을 모두 모은 보너스예요.</Text>
          </View>
        ) : null}
        {canClaim ? (
          <PillButton variant="primary" label={`+${stamps.rewardPoints}룹 보상 받기`} loading={claiming}
            disabled={claiming} onPress={onClaim} testID="notebook-claim-button" />
        ) : null}
        {stamps.completed && stamps.rewardClaimed && !claimed ? (
          <Text style={styles.detail}>우표북 완성 보상을 받았어요.</Text>
        ) : null}
        {claimError ? <Text accessibilityLiveRegion="polite" style={styles.error}>{claimError}</Text> : null}
      </View>
      <View style={styles.grid}>
        {byNeighborOrder(stamps.items, (stamp) => stamp.senderId).map((stamp) => (
          <StampCell key={stamp.senderId} stamp={stamp} />
        ))}
      </View>
    </View>
  );
}

function StampCell({ stamp }: { stamp: VillageNotebookStamp }) {
  if (!stamp.collected) {
    return (
      <View accessible accessibilityLabel={`${stamp.nameKo} 우표, 아직 모으지 못했어요`}
        testID={`notebook-stamp-${stamp.senderId}`} style={[styles.stampCell, styles.stampEmpty]}>
        <Text style={styles.stampEmptyMark}>?</Text>
        <Text style={styles.stampName}>{stamp.nameKo}</Text>
        <Text style={styles.caption}>{stamp.nameKo}의 엽서를 열면 우표가 찍혀요</Text>
      </View>
    );
  }
  return (
    <View accessible accessibilityLabel={`${stamp.nameKo} 우표 수집 완료, 엽서 ${stamp.openedCount}통 개봉`}
      testID={`notebook-stamp-${stamp.senderId}`} style={[styles.stampCell, styles.stampDone]}>
      <Text style={styles.stampMark}>✉</Text>
      <Text style={styles.stampName}>{stamp.nameKo}</Text>
      <Text style={styles.caption}>엽서 {stamp.openedCount}통 개봉</Text>
      {stamp.firstOpenedDate ? <Text style={styles.caption}>첫 수집 {postcardDateLabel(stamp.firstOpenedDate)}</Text> : null}
    </View>
  );
}

function PostcardsSection({ postcards, saves }: { postcards: VillageNotebookPostcard[]; saves: ReturnType<typeof useNpcSavedExpressions> }) {
  if (postcards.length === 0) {
    return (
      <View style={styles.card} testID="notebook-postcards-empty">
        <Text accessibilityRole="header" style={styles.cardTitle}>아직 열어 본 엽서가 없어요</Text>
        <Text style={styles.body}>아침 엽서를 열면 이곳에 차곡차곡 모여요.</Text>
      </View>
    );
  }
  return (
    <View style={styles.list} testID="notebook-postcards">
      {postcards.map((postcard) => {
        const sender = postcardSender(postcard.senderId);
        return (
          <View key={`${postcard.postcardDate}-${postcard.senderId}`} style={styles.card}>
            <Text accessibilityRole="header" style={styles.cardTitle}>{sender.name} · {sender.role}</Text>
            <Text style={styles.detail}>{postcardDateLabel(postcard.postcardDate)}</Text>
            <Text style={styles.english}>{postcard.messageEn}</Text>
            <TranslationToggle translation={postcard.messageKo} />
            <PostcardExpression suggestion={postcard.suggestedExpression} saves={saves} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { height: "88%", backgroundColor: colors.panel, borderColor: colors.line, borderWidth: lineWidth,
    borderTopLeftRadius: radius.panel, borderTopRightRadius: radius.panel, padding: space.lg, gap: space.md },
  heading: { ...type.guide, color: colors.ink, flexShrink: 1 },
  tabRow: { flexDirection: "row", gap: space.xs, padding: space.xs, borderRadius: radius.pill, borderWidth: lineWidth,
    borderColor: colors.line, backgroundColor: colors.panel },
  tabButton: { flex: 1, minHeight: minTouch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    paddingHorizontal: space.xs },
  tabButtonActive: { backgroundColor: colors.ink },
  tabText: { ...type.label, color: colors.inkSoft, textAlign: "center" },
  tabTextActive: { color: colors.panel, fontFamily: fontFamilyFor("700") },
  content: { gap: space.md, paddingBottom: space.sm },
  list: { gap: space.md },
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: lineWidth, borderRadius: radius.field,
    padding: space.md, gap: space.sm },
  cardTitle: { ...type.title, color: colors.ink },
  body: { ...type.body, color: colors.ink },
  english: { ...type.question, color: colors.ink },
  detail: { ...type.label, color: colors.inkSoft },
  caption: { ...type.caption, color: colors.inkSoft, textAlign: "center" },
  error: { ...type.label, color: colors.removed },
  episode: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.sm },
  episodeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  episodeTitle: { ...type.label, color: colors.ink, flexShrink: 1 },
  dayBadge: { ...type.label, color: colors.ink, backgroundColor: colors.panel, borderColor: colors.ink, borderWidth: 1,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  completeBadge: { ...type.label, color: colors.onAccent, alignSelf: "flex-start", backgroundColor: colors.accentInk,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  reward: { backgroundColor: colors.highlight, borderRadius: radius.field, padding: space.md, gap: space.xs },
  rewardText: { ...type.guide, color: colors.accentInk },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  stampCell: { width: "47%", flexGrow: 1, alignItems: "center", gap: space.xs, borderRadius: radius.field,
    borderWidth: lineWidth, padding: space.md },
  stampDone: { backgroundColor: colors.paper, borderColor: colors.stamp },
  stampEmpty: { backgroundColor: colors.sunken, borderColor: colors.stampEmpty, borderStyle: "dashed" },
  stampMark: { fontFamily: fontFamilyFor("700"), fontSize: 28, lineHeight: 34, color: colors.stamp },
  stampEmptyMark: { fontFamily: fontFamilyFor("700"), fontSize: 28, lineHeight: 34, color: colors.stampEmpty },
  stampName: { ...type.title, color: colors.ink }
});
