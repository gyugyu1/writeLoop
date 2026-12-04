import type {
  AdminPrompt,
  AdminPromptHint,
  AdminPromptHintRequest,
  AdminPromptRequest,
  AdminPromptTopicCatalogEntry,
  PromptCoachProfile,
  PromptDifficulty
} from "@/lib/types";

export const PROMPT_DIFFICULTY_OPTIONS: PromptDifficulty[] = ["I", "A", "B", "C"];
export const HINT_TYPE_OPTIONS = [
  "STARTER",
  "VOCAB_WORD",
  "VOCAB_PHRASE",
  "STRUCTURE",
  "DETAIL",
  "LINKER"
] as const;

export const emptyCoachProfile: PromptCoachProfile = {
  primaryCategory: "GENERAL",
  secondaryCategories: [],
  preferredExpressionFamilies: [],
  avoidFamilies: [],
  starterStyle: "DIRECT",
  notes: ""
};

export const emptyPromptForm: AdminPromptRequest = {
  topicCategory: "",
  topicDetail: "",
  difficulty: "A",
  questionEn: "",
  questionKo: "",
  tip: "",
  displayOrder: 0,
  active: true,
  coachProfile: { ...emptyCoachProfile }
};

export const emptyHintForm: AdminPromptHintRequest = {
  hintType: "STARTER",
  title: "",
  items: [],
  displayOrder: 0,
  active: true
};

export function parseHintItemsInput(value: string) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatHintItemsInput(values?: string[]) {
  return (values ?? []).join("\n");
}

export function parseListInput(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatListInput(values?: string[]) {
  return (values ?? []).join(", ");
}

export function toPromptForm(prompt: AdminPrompt): AdminPromptRequest {
  return {
    topicCategory: prompt.topicCategory,
    topicDetail: prompt.topicDetail,
    difficulty: prompt.difficulty,
    questionEn: prompt.questionEn,
    questionKo: prompt.questionKo,
    tip: prompt.tip,
    displayOrder: prompt.displayOrder,
    active: prompt.active,
    coachProfile: {
      ...emptyCoachProfile,
      ...(prompt.coachProfile ?? {})
    }
  };
}

export function toHintForm(hint: AdminPromptHint): AdminPromptHintRequest {
  return {
    hintType: hint.hintType,
    title: hint.title ?? "",
    items: (hint.items ?? []).map((item) => item.content),
    displayOrder: hint.displayOrder,
    active: hint.active
  };
}

export function getPromptTopicDetails(
  topicCatalog: AdminPromptTopicCatalogEntry[],
  topicCategory: string
) {
  return topicCatalog.find((entry) => entry.category === topicCategory)?.details ?? [];
}

export function updateTopicSelection(
  topicCatalog: AdminPromptTopicCatalogEntry[],
  current: AdminPromptRequest,
  nextTopicCategory: string,
  nextTopicDetail?: string
): AdminPromptRequest {
  const allowedDetails = getPromptTopicDetails(topicCatalog, nextTopicCategory);
  const resolvedTopicDetail =
    nextTopicDetail !== undefined
      ? nextTopicDetail
      : allowedDetails.includes(current.topicDetail)
        ? current.topicDetail
        : "";

  return {
    ...current,
    topicCategory: nextTopicCategory,
    topicDetail: resolvedTopicDetail
  };
}
