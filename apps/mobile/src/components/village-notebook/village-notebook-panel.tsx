import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PostcardExpression } from "@/components/home/postcard-expression";
import { useNpcSavedExpressions } from "@/components/home/use-npc-saved-expressions";
import PillButton from "@/components/loop-card/pill-button";
import { SheetCloseButton, sheetHeaderRow } from "@/components/loop-card/round-icon-button";
import { TranslationToggle } from "@/components/translation-toggle";
import { npcImpressionLine } from "@/lib/npc-friendship";
import type {
  NpcKeepsake, VillageNotebook, VillageNotebookEpisode, VillageNotebookNeighbor, VillageNotebookPostcard, VillageNotebookStamp
} from "@/lib/types";
import { episodeDateLabel, episodeDateRangeLabel, episodeStatusLabel, startedEpisodes } from "@/lib/village-notebook-episode";
import { claimableStampMilestone, postcardDateLabel, postcardSender, stampMilestones } from "@/lib/village-postcard";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, CONTROL_MAX_FONT_SCALE, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";
import { useVillageNotebook } from "./use-village-notebook";
import { WeeklyLetterArchive } from "./weekly-letter-archive";
import { stampDateLabel, villageStampArt } from "./village-stamp-art";

type NotebookTab = "neighbors" | "stamps" | "postcards";
const TABS: { key: NotebookTab; label: string }[] = [
  { key: "neighbors", label: "이웃 도감" },
  { key: "stamps", label: "우표북" },
  { key: "postcards", label: "받은 엽서함" }
];

/** 도감·우표북이 늘 같은 순서로 보이게 하는 이웃 순서(서버 순서와 같다). 모르는 이웃은 뒤에 둔다 */
const NEIGHBOR_ORDER = ["oliver", "hazel", "arthur", "chloe", "leo", "celine", "milo", "luna", "kyle", "bruno"];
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
  const [weeklyArchive, setWeeklyArchive] = useState(false);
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
              style={[styles.tabButton, active && styles.tabButtonActive]} onPress={() => { setTab(key); setWeeklyArchive(false); }}>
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
          <>
            <PillButton label={weeklyArchive ? "아침 엽서함으로" : "주간 편지함"} onPress={() => setWeeklyArchive(!weeklyArchive)} />
            {weeklyArchive ? <WeeklyLetterArchive key={userId} userId={userId} />
              : <PostcardsSection postcards={notebook.postcards} saves={saves} />}
          </>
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
  const art = villageStampArt(neighbor.id);
  return (
    <View style={styles.card} testID={`notebook-neighbor-${neighbor.id}`}>
      <View style={styles.neighborHeader}>
        {art?.image ? (
          <View testID={`notebook-neighbor-portrait-${neighbor.id}`} style={[styles.portrait, { borderColor: art.color }]}>
            <Image source={art.image} resizeMode="cover" accessibilityIgnoresInvertColors style={styles.portraitImage} />
          </View>
        ) : null}
        <Text accessibilityRole="header" style={[styles.cardTitle, styles.neighborTitle]}>{neighbor.nameKo} · {neighbor.roleKo}</Text>
      </View>
      {neighbor.personalityLabelKo ? (
        <Text testID={`notebook-neighbor-personality-${neighbor.id}`} accessibilityLabel={`성격, ${neighbor.personalityLabelKo}`} style={styles.personalityBadge}>
          {neighbor.personalityLabelKo}
        </Text>
      ) : null}
      {neighbor.personalitySummaryKo ? (
        <Text testID={`notebook-neighbor-personality-summary-${neighbor.id}`} style={styles.body}>{neighbor.personalitySummaryKo}</Text>
      ) : null}
      {neighbor.introKo ? <Text style={styles.body}>{neighbor.introKo}</Text> : null}
      {friendship ? <Text testID={`notebook-neighbor-impression-${neighbor.id}`} style={styles.impression}>{npcImpressionLine({ serverLine: friendship.impressionKo, tone: neighbor.relationshipTone, level: friendship.level })}</Text> : null}
      {neighbor.keepsake ? <KeepsakeCard neighborId={neighbor.id} keepsake={neighbor.keepsake} /> : null}
      {startedEpisodes(neighbor.episodes).map((episode) => (
        <EpisodeMemoryCard key={episode.key} neighborId={neighbor.id} episode={episode} />
      ))}
      <Text style={styles.detail}>
        개봉한 엽서 {neighbor.openedPostcardCount}통{neighbor.stampCollected ? " · 우표 수집 완료" : ""}
      </Text>
    </View>
  );
}

/**
 * 단짝이 되어 이웃에게서 받은 애장품 기념 카드: 이름·사연 한 줄·받은 날짜(M월 D일).
 * 아직 받지 못했으면 부르는 쪽이 그리지 않는다(빈 칸·잠금 표시 없음).
 */
function KeepsakeCard({ neighborId, keepsake }: { neighborId: string; keepsake: NpcKeepsake }) {
  const date = keepsake.receivedDate ? episodeDateLabel(keepsake.receivedDate) : "";
  return (
    <View accessible testID={`notebook-keepsake-${neighborId}`}
      accessibilityLabel={`받은 애장품, ${keepsake.nameKo}${keepsake.descriptionKo ? `, ${keepsake.descriptionKo}` : ""}${date ? `, ${date}에 받았어요` : ""}`}
      style={styles.keepsake}>
      <Text style={styles.keepsakeLabel}>🎁 받은 애장품</Text>
      <Text style={styles.keepsakeName}>{keepsake.nameKo}</Text>
      {keepsake.descriptionKo ? <Text style={styles.body}>{keepsake.descriptionKo}</Text> : null}
      {date ? <Text style={styles.detail}>{date}에 받았어요</Text> : null}
    </View>
  );
}

/**
 * 이웃과 겪은 에피소드 한 편의 추억 노트. 제목·함께한 날짜·상태를 보이고, 기록이 있으면 탭해서 장면별 한 줄 메모를 펼친다(기본 접힘).
 * 진행 일수·완주·예고 같은 게임 지표는 보이지 않는다. 기록(entries)이 없는 옛 서버 응답은 제목·상태만 보인다.
 */
function EpisodeMemoryCard({ neighborId, episode }: { neighborId: string; episode: VillageNotebookEpisode }) {
  const [open, setOpen] = useState(false);
  const entries = episode.entries ?? [];
  const range = episodeDateRangeLabel(episode);
  const head = (
    <>
      <View style={styles.episodeHeadText}>
        <Text style={styles.episodeTitle}>📖 {episode.titleKo}</Text>
        {range ? <Text style={styles.detail}>{range}</Text> : null}
        <Text style={styles.detail}>{episodeStatusLabel(episode)}</Text>
      </View>
      {entries.length > 0 ? (
        <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.episodeChevron}>{open ? "▴" : "▾"}</Text>
      ) : null}
    </>
  );
  return (
    <View style={styles.episode} testID={`notebook-episode-${neighborId}-${episode.key}`}>
      {entries.length > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${episode.titleKo}, ${range ? `${range}, ` : ""}${episodeStatusLabel(episode)}, 기록 ${open ? "접기" : "펼치기"}`}
          accessibilityState={{ expanded: open }} style={styles.episodeHead} onPress={() => setOpen(!open)}>
          {head}
        </Pressable>
      ) : <View style={styles.episodeHead}>{head}</View>}
      {open ? (
        <View style={styles.memoList} testID={`notebook-episode-entries-${neighborId}-${episode.key}`}>
          {entries.map((entry, index) => (
            <View key={`${entry.date}-${index}`} style={styles.memo}>
              <Text style={styles.memoHead}>{episodeDateLabel(entry.date)} · {entry.sceneTitleKo}</Text>
              {entry.note ? <Text style={styles.memoNote}>{entry.note}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

type StampsProps = {
  stamps: VillageNotebook["stamps"];
  claiming: boolean;
  claimError: string;
  claimed: { earned: number; count: number } | null;
  onClaim: () => void;
};

function StampsSection({ stamps, claiming, claimError, claimed, onClaim }: StampsProps) {
  const milestones = stampMilestones(stamps);
  const last = milestones[milestones.length - 1];
  const next = milestones.find((milestone) => !milestone.reached);
  const claimable = claimableStampMilestone(stamps);
  // 모든 단계를 다 받은 뒤에만 '모두 받았어요'를 적는다(이번에 받은 배너가 떠 있으면 배너가 대신한다)
  const allClaimed = milestones.every((milestone) => milestone.claimed);
  return (
    <View style={styles.list} testID="notebook-stamps">
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.cardTitle}>
          우표 {stamps.collectedCount}/{stamps.totalCount}
        </Text>
        {stamps.collectedCount >= stamps.totalCount && last.reached ? (
          <Text testID="notebook-stamp-complete-badge" style={styles.completeBadge}>🎖 우표북 완성</Text>
        ) : next ? (
          <Text style={styles.detail}>
            {next.count >= stamps.totalCount
              ? "모든 이웃의 엽서를 열면 우표북이 완성되고, 마을이 작은 답례를 준비해 둬요."
              : "이웃의 엽서를 더 열어 우표를 모으면, 마을이 작은 답례를 건네요."}
          </Text>
        ) : null}
        {milestones.length > 1 ? (
          <View style={styles.milestones} testID="notebook-stamp-milestones">
            {milestones.map((milestone) => {
              const status = milestone.claimed ? "받음" : milestone.reached ? "받을 수 있어요"
                : `${Math.min(stamps.collectedCount, milestone.count)}/${milestone.count}`;
              return (
                <View key={milestone.count} accessible testID={`notebook-stamp-milestone-${milestone.count}`}
                  accessibilityLabel={`우표 ${milestone.count}종 마을 답례, ${status}`}
                  style={styles.milestoneRow}>
                  <Text style={styles.milestoneTitle}>{milestone.claimed ? "✅" : milestone.reached ? "🎁" : "▫️"} 우표 {milestone.count}종 · 마을 답례</Text>
                  <Text style={[styles.milestoneStatus, milestone.reached && !milestone.claimed && styles.milestoneReady]}>{status}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
        {claimed ? (
          <View accessibilityLiveRegion="polite" testID="notebook-claim-banner" style={styles.reward}>
            <Text style={styles.rewardText}>우표가 모여 마을 답례가 도착했어요.</Text>
            <Text style={styles.detail}>우표 {claimed.count || stamps.totalCount}종을 모았어요.</Text>
          </View>
        ) : null}
        {claimable ? (
          <PillButton variant="primary" label="답례 받기" loading={claiming}
            disabled={claiming} onPress={onClaim} testID="notebook-claim-button" />
        ) : null}
        {allClaimed && !claimed ? (
          <Text style={styles.detail}>우표북 완성 답례를 받았어요.</Text>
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

/** 우표 둘레의 톱니(perforation). 우표 종이 가장자리에 판 바탕색 동그라미를 한 줄로 늘어놓아 구멍처럼 보이게 한다 */
const PERFORATION_HORIZONTAL = 10;
const PERFORATION_VERTICAL = 12;
const dots = (count: number) => Array.from({ length: count }, (_, index) => index);

function Perforations() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden>
      <View style={[styles.perfRow, styles.perfTop]}>{dots(PERFORATION_HORIZONTAL).map((i) => <View key={i} style={styles.perfDot} />)}</View>
      <View style={[styles.perfRow, styles.perfBottom]}>{dots(PERFORATION_HORIZONTAL).map((i) => <View key={i} style={styles.perfDot} />)}</View>
      <View style={[styles.perfColumn, styles.perfLeft]}>{dots(PERFORATION_VERTICAL).map((i) => <View key={i} style={styles.perfDot} />)}</View>
      <View style={[styles.perfColumn, styles.perfRight]}>{dots(PERFORATION_VERTICAL).map((i) => <View key={i} style={styles.perfDot} />)}</View>
    </View>
  );
}

/** 수집형 우표 한 칸. 일러스트가 칸 전체를 채우고, 수집하면 풀컬러·우편 소인·이름표가, 못 모았으면 세피아 베일·잠금·힌트가 얹힌다 */
function StampCell({ stamp }: { stamp: VillageNotebookStamp }) {
  const art = villageStampArt(stamp.senderId);
  const color = art?.color ?? colors.stamp;
  const label = stamp.collected
    ? `${stamp.nameKo} 우표 수집 완료, 엽서 ${stamp.openedCount}통 개봉`
    : `${stamp.nameKo} 우표, 아직 모으지 못했어요`;
  return (
    <View accessible accessibilityLabel={label} testID={`notebook-stamp-${stamp.senderId}`} style={styles.stampCell}>
      <View style={styles.stampPaper}>
        <View style={[styles.stampFrame, { borderColor: stamp.collected ? color : colors.stampEmpty }]}>
          {art?.image ? (
            <Image source={art.image} resizeMode="cover" accessibilityIgnoresInvertColors
              style={[StyleSheet.absoluteFill, !stamp.collected && styles.stampArtFaded]} />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.stampArtFallback]} />
          )}
          {!stamp.collected ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.stampVeil]} /> : null}
          {art ? (
            <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.stampNumber, stamp.collected && { color }]}>{art.number}</Text>
          ) : null}
          {stamp.collected ? (
            <View testID={`notebook-stamp-postmark-${stamp.senderId}`} style={[styles.postmark, { borderColor: color }]}>
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.postmarkLabel, { color }]}>수집</Text>
              <Text maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={[styles.postmarkCount, { color }]}>{stamp.openedCount}통</Text>
            </View>
          ) : (
            <View style={styles.lockBadge}>
              <Text style={styles.lockMark}>🔒</Text>
            </View>
          )}
          <View style={styles.nameplate}>
            <Text numberOfLines={1} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE} style={styles.stampName}>{stamp.nameKo}</Text>
            {stamp.collected ? (
              stamp.firstOpenedDate ? (
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                  style={styles.stampDate}>첫 수집 {stampDateLabel(stamp.firstOpenedDate)}</Text>
              ) : null
            ) : (
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={CONTROL_MAX_FONT_SCALE}
                style={styles.stampDate}>엽서 개봉 시 수집</Text>
            )}
          </View>
        </View>
      </View>
      <Perforations />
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

/** 우표 종이 색, 톱니 크기·바깥 여백, 도감 미니 초상화 크기 */
const STAMP_PAPER = "#FFFBEF";
const PERF_DOT = 8;
const PERF_INSET = 10;
const PORTRAIT = 46;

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
  impression: { ...type.body, color: colors.inkSoft },
  episode: { backgroundColor: colors.sunken, borderRadius: radius.field, padding: space.md, gap: space.xs },
  episodeHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: minTouch },
  episodeHeadText: { flex: 1, gap: space.xs },
  episodeChevron: { ...type.caption, color: colors.inkSoft },
  episodeTitle: { ...type.label, color: colors.ink, flexShrink: 1 },
  keepsake: { backgroundColor: colors.highlight, borderColor: colors.accentInk, borderWidth: lineWidth, borderRadius: radius.field,
    padding: space.md, gap: space.xs },
  keepsakeLabel: { ...type.label, color: colors.accentInk },
  keepsakeName: { ...type.title, color: colors.ink },
  memoList: { gap: space.sm },
  memo: { backgroundColor: colors.paper, borderLeftColor: colors.stampEmpty, borderLeftWidth: 3, borderRadius: radius.field,
    paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs },
  memoHead: { ...type.label, color: colors.inkSoft },
  memoNote: { ...type.body, color: colors.ink },
  personalityBadge: { ...type.label, color: colors.ink, alignSelf: "flex-start", backgroundColor: colors.sunken,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  completeBadge: { ...type.label, color: colors.onAccent, alignSelf: "flex-start", backgroundColor: colors.accentInk,
    borderRadius: space.sm, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: space.xs },
  reward: { backgroundColor: colors.highlight, borderRadius: radius.field, padding: space.md, gap: space.xs },
  milestones: { gap: space.xs },
  milestoneRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm,
    backgroundColor: colors.sunken, borderRadius: radius.field, paddingHorizontal: space.md, paddingVertical: space.sm },
  milestoneTitle: { ...type.label, color: colors.ink, flexShrink: 1 },
  milestoneStatus: { ...type.label, color: colors.inkSoft },
  milestoneReady: { color: colors.accentInk, fontFamily: fontFamilyFor("700") },
  rewardText: { ...type.guide, color: colors.accentInk },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
  stampCell: { width: "47%", flexGrow: 1, borderRadius: 6, backgroundColor: STAMP_PAPER, borderColor: colors.sunken, borderWidth: 1,
    padding: PERF_INSET },
  stampPaper: { borderRadius: 3, overflow: "hidden" },
  stampFrame: { aspectRatio: 4 / 5, overflow: "hidden", borderWidth: 2, borderRadius: 3, backgroundColor: colors.sunken },
  stampArtFaded: { opacity: 0.4 },
  stampArtFallback: { backgroundColor: colors.sunken },
  stampVeil: { backgroundColor: "rgba(214, 190, 150, 0.45)" },
  stampNumber: { position: "absolute", top: space.xs, left: space.xs, ...type.caption, fontSize: 11, lineHeight: 14, color: colors.stampEmpty,
    backgroundColor: "rgba(255, 251, 239, 0.82)", borderRadius: 4, overflow: "hidden", paddingHorizontal: 5, paddingVertical: 1 },
  postmark: { position: "absolute", top: space.xs, right: space.xs, width: 46, height: 46, borderRadius: 23, borderWidth: 2,
    alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255, 251, 239, 0.78)", transform: [{ rotate: "-14deg" }] },
  postmarkLabel: { fontFamily: fontFamilyFor("700"), fontSize: 9, lineHeight: 11 },
  postmarkCount: { fontFamily: fontFamilyFor("800"), fontSize: 14, lineHeight: 16 },
  lockBadge: { position: "absolute", top: "34%", alignSelf: "center", width: 40, height: 40, borderRadius: 20, alignItems: "center",
    justifyContent: "center", backgroundColor: "rgba(255, 251, 239, 0.85)", borderWidth: 1, borderColor: colors.stampEmpty },
  lockMark: { fontFamily: fontFamilyFor("700"), fontSize: 18, lineHeight: 22 },
  nameplate: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.sm, paddingVertical: 5,
    backgroundColor: "rgba(255, 246, 230, 0.93)", borderTopWidth: 1, borderTopColor: colors.sunken },
  stampName: { ...type.title, color: colors.ink },
  stampDate: { ...type.caption, fontSize: 12, lineHeight: 16, color: colors.inkSoft },
  perfRow: { position: "absolute", left: PERF_INSET, right: PERF_INSET, flexDirection: "row", justifyContent: "space-between" },
  perfColumn: { position: "absolute", top: PERF_INSET, bottom: PERF_INSET, justifyContent: "space-between" },
  perfTop: { top: -PERF_DOT / 2 },
  perfBottom: { bottom: -PERF_DOT / 2 },
  perfLeft: { left: -PERF_DOT / 2 },
  perfRight: { right: -PERF_DOT / 2 },
  perfDot: { width: PERF_DOT, height: PERF_DOT, borderRadius: PERF_DOT / 2, backgroundColor: colors.panel },
  neighborHeader: { flexDirection: "row", alignItems: "center", gap: space.md },
  neighborTitle: { flexShrink: 1 },
  portrait: { width: PORTRAIT, height: PORTRAIT, borderRadius: radius.chip / 2 + 2, borderWidth: 2, overflow: "hidden", backgroundColor: colors.sunken },
  portraitImage: { position: "absolute", width: PORTRAIT * 1.5, height: PORTRAIT * 1.5 * 1.25, left: -PORTRAIT * 0.25, top: -PORTRAIT * 0.14 }
});
