import { captureRelationshipWriter } from "../npc-relationship-cache";
import { readLoopPoints } from "../loop-points";
import { readRelationshipTone } from "../npc-mood";
import type {
  LoopPointsReward, NpcKeepsake, VillageNotebook, VillageNotebookEpisodeEntry, VillageNotebookNeighbor, VillageNotebookPostcard, VillageNotebookStamp,
  VillageNotebookStamps, VillagePostcard, VillagePostcardOpenResponse, VillageStampMilestone
} from "../types";
import { apiFetch, LAROOP_DIALOGUE_PATH, parseApiError } from "./http";
import { readDialoguePack } from "../laroop-dialogue";

export async function getTodayLaroopDialogue() {
  const response = await apiFetch(LAROOP_DIALOGUE_PATH, { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "라룹이 대사를 불러오지 못했어요.");
  return readDialoguePack(await response.json());
}

export interface VillageSeed {
  seed: number;
  layoutVersion: number;
}

export function isVillageSeed(value: unknown): value is VillageSeed {
  if (!value || typeof value !== "object") return false;
  const { seed, layoutVersion } = value as Partial<VillageSeed>;
  return typeof seed === "number" && Number.isInteger(seed) && seed >= 1 && seed <= 0xffffffff
    && typeof layoutVersion === "number" && Number.isSafeInteger(layoutVersion) && layoutVersion > 0;
}

export async function getVillage(): Promise<VillageSeed> {
  const response = await apiFetch("/api/village");
  if (!response.ok) throw await parseApiError(response, "마을을 불러오지 못했어요.");
  const value: unknown = await response.json();
  if (!isVillageSeed(value)) throw new Error("마을 배치 정보를 읽을 수 없어요.");
  return { seed: value.seed, layoutVersion: value.layoutVersion };
}

const isText = (value: unknown): value is string => typeof value === "string";

/** 엽서 응답을 읽는다. 필수 글이 없거나 모양이 다르면 null(화면은 엽서가 없는 것으로 둔다). */
export function readVillagePostcard(value: unknown): VillagePostcard | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.emptyMailbox === true) {
    return {
      emptyMailbox: true, opened: true, senderId: "", postcardDate: isText(record.postcardDate) ? record.postcardDate : "",
      messageEn: "", messageKo: isText(record.messageKo) && record.messageKo.trim() ? record.messageKo :
        "아직 도착한 새 편지가 없어요. 이웃들과 더 친해지면 편지가 올지도 몰라요.",
      suggestedExpression: { expression: "", meaningKo: "", exampleEn: "" }
    };
  }
  const expression = record.suggestedExpression as Record<string, unknown> | null | undefined;
  if (!isText(record.postcardDate) || !isText(record.senderId) || !isText(record.messageEn) || !isText(record.messageKo)) return null;
  if (!expression || typeof expression !== "object" || !isText(expression.expression) || !expression.expression.trim()) return null;
  return {
    postcardDate: record.postcardDate,
    senderId: record.senderId,
    messageEn: record.messageEn,
    messageKo: record.messageKo,
    suggestedExpression: {
      expression: expression.expression,
      meaningKo: isText(expression.meaningKo) ? expression.meaningKo : "",
      exampleEn: isText(expression.exampleEn) ? expression.exampleEn : ""
    },
    opened: record.opened === true
  };
}

/** 오늘의 엽서를 조회한다(조회만으로는 룹이 쌓이지 않는다). 비로그인은 401이다. */
export async function getTodayVillagePostcard(): Promise<VillagePostcard> {
  const response = await apiFetch("/api/village/postcards/today");
  if (!response.ok) throw await parseApiError(response, "오늘의 엽서를 불러오지 못했어요.");
  const postcard = readVillagePostcard(await response.json());
  if (!postcard) throw new Error("엽서를 읽을 수 없어요.");
  return postcard;
}

/** 오늘의 엽서를 연다. 그날 첫 개봉이면 loopReward에 +5룹이 오고, 다시 열면 null이다. 자정을 넘겼으면 응답의 새 엽서를 쓴다. */
export async function openTodayVillagePostcard(): Promise<VillagePostcardOpenResponse> {
  const response = await apiFetch("/api/village/postcards/today/open", { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "엽서를 열지 못했어요.");
  const value: unknown = await response.json();
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const postcard = readVillagePostcard(record.postcard);
  if (!postcard) throw new Error("엽서를 읽을 수 없어요.");
  return {
    postcard: { ...postcard, opened: true },
    loopReward: readLoopPoints(record.loopReward),
    // 옛 서버 응답에는 없다
    stampCollectionReward: readLoopPoints(record.stampCollectionReward)
  };
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function readEpisodeEntries(values: unknown[]): VillageNotebookEpisodeEntry[] {
  return values.flatMap((item) => {
    const entry = asRecord(item);
    if (!entry || !isText(entry.date) || !isText(entry.sceneTitleKo)) return [];
    return [{ date: entry.date, sceneTitleKo: entry.sceneTitleKo, note: isText(entry.note) ? entry.note : "" }];
  });
}

/** 애장품 한 개를 읽는다. 이름·날짜가 없거나 모양이 다르면 null(기념 카드를 그리지 않는다). 옛 서버 응답에는 없다. */
export function readNpcKeepsake(value: unknown): NpcKeepsake | null {
  const record = asRecord(value);
  if (!record || !isText(record.key) || !isText(record.nameKo) || !record.nameKo.trim()) return null;
  return {
    key: record.key,
    nameKo: record.nameKo,
    nameEn: isText(record.nameEn) ? record.nameEn : "",
    descriptionKo: isText(record.descriptionKo) ? record.descriptionKo : "",
    receivedDate: isText(record.receivedDate) ? record.receivedDate : "",
    futureFurnitureItemId: isText(record.futureFurnitureItemId) ? record.futureFurnitureItemId : null
  };
}

function readNotebookNeighbor(value: unknown): VillageNotebookNeighbor | null {
  const record = asRecord(value);
  if (!record || !isText(record.id) || !isText(record.nameKo)) return null;
  const friendship = asRecord(record.friendship);
  const episodes = Array.isArray(record.episodes) ? record.episodes : [];
  return {
    id: record.id,
    nameKo: record.nameKo,
    roleKo: isText(record.roleKo) ? record.roleKo : "",
    introKo: isText(record.introKo) ? record.introKo : "",
    hasDialogue: record.hasDialogue === true,
    openedPostcardCount: isCount(record.openedPostcardCount) ? record.openedPostcardCount : 0,
    stampCollected: record.stampCollected === true,
    friendship: friendship && typeof friendship.level === "number" && isText(friendship.titleKo)
      ? {
        level: friendship.level,
        ...(isText(friendship.impressionKo) && { impressionKo: friendship.impressionKo.trim() }),
        titleKo: friendship.titleKo,
        points: isCount(friendship.points) ? friendship.points : 0,
        nextLevelPoints: typeof friendship.nextLevelPoints === "number" ? friendship.nextLevelPoints : null
      }
      : null,
    clearedMissionCount: isCount(record.clearedMissionCount) ? record.clearedMissionCount : 0,
    practicedExpressionCount: isCount(record.practicedExpressionCount) ? record.practicedExpressionCount : 0,
    keepsake: readNpcKeepsake(record.keepsake),
    // 옛 서버 응답에는 없다. 빈 글은 없는 것으로 본다
    personalityLabelKo: isText(record.personalityLabelKo) && record.personalityLabelKo.trim() ? record.personalityLabelKo.trim() : null,
    personalitySummaryKo: isText(record.personalitySummaryKo) && record.personalitySummaryKo.trim() ? record.personalitySummaryKo.trim() : null,
    // 서운함·냉랭함일 때만 온다. 모르는 값·옛 서버 응답이면 키를 두지 않는다(평소)
    ...(readRelationshipTone(record.relationshipTone) && { relationshipTone: readRelationshipTone(record.relationshipTone) }),
    episodes: episodes.flatMap((item) => {
      const episode = asRecord(item);
      if (!episode || !isText(episode.key) || !isText(episode.titleKo)) return [];
      return [{
        key: episode.key,
        titleKo: episode.titleKo,
        clearedDays: isCount(episode.clearedDays) ? episode.clearedDays : 0,
        completed: episode.completed === true,
        // 옛 서버 응답에는 entries가 없다. 없으면 필드도 두지 않는다
        ...(Array.isArray(episode.entries) ? { entries: readEpisodeEntries(episode.entries) } : {})
      }];
    })
  };
}

function readNotebookStamps(value: unknown): VillageNotebookStamps | null {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.items)) return null;
  const items = record.items.flatMap((item): VillageNotebookStamp[] => {
    const stamp = asRecord(item);
    if (!stamp || !isText(stamp.senderId) || !isText(stamp.nameKo)) return [];
    return [{
      senderId: stamp.senderId,
      nameKo: stamp.nameKo,
      roleKo: isText(stamp.roleKo) ? stamp.roleKo : "",
      collected: stamp.collected === true,
      openedCount: isCount(stamp.openedCount) ? stamp.openedCount : 0,
      firstOpenedDate: isText(stamp.firstOpenedDate) ? stamp.firstOpenedDate : null
    }];
  });
  return {
    collectedCount: isCount(record.collectedCount) ? record.collectedCount : items.filter((item) => item.collected).length,
    totalCount: isCount(record.totalCount) ? record.totalCount : items.length,
    completed: record.completed === true,
    rewardPoints: isCount(record.rewardPoints) ? record.rewardPoints : 50,
    rewardClaimed: record.rewardClaimed === true,
    items,
    ...readStampMilestones(record.milestones)
  };
}

/** 우표북 완성 단계(옛 서버 응답에는 없다). 모양이 다른 단계는 버리고 count 오름차순으로 둔다. 배열이 아니면 필드를 두지 않는다. */
function readStampMilestones(value: unknown): { milestones?: VillageStampMilestone[] } {
  if (!Array.isArray(value)) return {};
  const milestones = value.flatMap((item): VillageStampMilestone[] => {
    const milestone = asRecord(item);
    if (!milestone || !isCount(milestone.count) || milestone.count < 1 || !isCount(milestone.rewardPoints)) return [];
    return [{ count: milestone.count, rewardPoints: milestone.rewardPoints, reached: milestone.reached === true, claimed: milestone.claimed === true }];
  });
  return { milestones: milestones.sort((a, b) => a.count - b.count) };
}

/** 이웃 수첩 응답을 읽는다. 우표북이나 이웃 목록의 모양이 다르면 null(화면은 불러오지 못한 것으로 둔다). */
export function readVillageNotebook(value: unknown): VillageNotebook | null {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.neighbors)) return null;
  const stamps = readNotebookStamps(record.stamps);
  if (!stamps) return null;
  const neighbors = record.neighbors.flatMap((item) => {
    const neighbor = readNotebookNeighbor(item);
    return neighbor ? [neighbor] : [];
  });
  const postcards = (Array.isArray(record.postcards) ? record.postcards : []).flatMap((item): VillageNotebookPostcard[] => {
    const postcard = readVillagePostcard(item);
    if (!postcard) return [];
    const { opened: _opened, ...rest } = postcard;
    return [rest];
  });
  return { neighbors, stamps, postcards };
}

/** 이웃 수첩(이웃 도감·우표북·받은 엽서)을 조회한다. 조회만으로는 룹이 쌓이지 않는다. postcardLimit은 보관함 개수(서버 기본 30). */
export async function getVillageNotebook(postcardLimit?: number): Promise<VillageNotebook> {
  const remember = captureRelationshipWriter();
  const path = postcardLimit === undefined ? "/api/village/notebook" : `/api/village/notebook?postcardLimit=${postcardLimit}`;
  const response = await apiFetch(path);
  if (!response.ok) throw await parseApiError(response, "이웃 수첩을 불러오지 못했어요.");
  const notebook = readVillageNotebook(await response.json());
  if (!notebook) throw new Error("이웃 수첩을 읽을 수 없어요.");
  for (const neighbor of notebook.neighbors) remember(neighbor.id, neighbor);
  return notebook;
}

/** 우표 완성 보상을 수령한다(달성했지만 받지 않은 가장 낮은 단계 하나: 6종 +50룹, 9종 +80룹). 이미 받았으면 reward가 null, 아직 완성 전이면 오류(409)다. */
export async function claimVillageStampReward(): Promise<LoopPointsReward | null> {
  const response = await apiFetch("/api/village/stamps/claim", { method: "POST" });
  if (!response.ok) throw await parseApiError(response, "우표 보상을 받지 못했어요.");
  const value: unknown = await response.json();
  return readLoopPoints(asRecord(value)?.reward);
}
