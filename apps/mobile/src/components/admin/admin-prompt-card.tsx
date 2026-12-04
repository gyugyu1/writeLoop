import { ActivityIndicator, Pressable, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import type { AdminPrompt } from "@/lib/types";
import { getDifficultyLabel } from "./admin-format";
import {
  PROMPT_DIFFICULTY_OPTIONS,
  formatListInput,
  getPromptTopicDetails,
  parseListInput,
  toPromptForm,
  updateTopicSelection
} from "./admin-forms";
import { AdminHintEditor } from "./admin-hint-editor";
import { AdminNewHintForm } from "./admin-new-hint-form";
import { Field } from "./admin-primitives";
import { styles } from "./admin-styles";
import type { AdminPromptsController } from "./use-admin-prompts";

export function AdminPromptCard({
  prompt,
  controller
}: {
  prompt: AdminPrompt;
  controller: AdminPromptsController;
}) {
  const {
    topicCatalog,
    promptForms,
    expandedPromptIds,
    setExpandedPromptIds,
    isActionPending,
    updatePromptForm,
    updatePromptCoachProfile,
    handleSavePrompt,
    handleDeactivatePrompt
  } = controller;
  const isExpanded = expandedPromptIds[prompt.id] ?? false;
  const promptForm = promptForms[prompt.id] ?? toPromptForm(prompt);
  const availableDetails = getPromptTopicDetails(topicCatalog, promptForm.topicCategory);

  return (
    <View style={styles.promptCard}>
      <Pressable
        style={styles.promptCardHeader}
        onPress={() =>
          setExpandedPromptIds((current) => ({
            ...current,
            [prompt.id]: !current[prompt.id]
          }))
        }
      >
        <View style={styles.promptCardTopRow}>
          <View style={styles.promptBadgeRow}>
            <View
              style={[
                styles.promptStateBadge,
                prompt.active
                  ? styles.promptStateBadgeActive
                  : styles.promptStateBadgeInactive
              ]}
            >
              <Text
                style={[
                  styles.promptStateBadgeText,
                  prompt.active
                    ? styles.promptStateBadgeTextActive
                    : styles.promptStateBadgeTextInactive
                ]}
              >
                {prompt.active ? "활성" : "비활성"}
              </Text>
            </View>
            <View style={styles.difficultyBadge}>
              <Text style={styles.difficultyBadgeText}>
                {getDifficultyLabel(prompt.difficulty)}
              </Text>
            </View>
          </View>
          <Text style={styles.promptExpandText}>
            {isExpanded ? "접기" : "펼치기"}
          </Text>
        </View>

        <Text style={styles.promptTopic}>{prompt.topic}</Text>
        <Text style={styles.promptQuestion}>{prompt.questionEn}</Text>
        <Text style={styles.promptMeta}>
          {prompt.topicCategory} · {prompt.topicDetail} · 힌트 {prompt.hints.length}개 · 정렬{" "}
          {prompt.displayOrder}
        </Text>
      </Pressable>

      {isExpanded ? (
        <View style={styles.promptEditorBody}>
          <Field label="주제 카테고리">
            <AppTextInput
              style={styles.input}
              value={promptForm.topicCategory}
              onChangeText={(value) =>
                updatePromptForm(prompt.id, (current) => ({
                  ...current,
                  topicCategory: value
                }))
              }
              placeholder="예: Routine"
              placeholderTextColor="#AE9A87"
            />
            <View style={styles.chipRow}>
              {topicCatalog.map((entry) => (
                <Pressable
                  key={entry.category}
                  style={[
                    styles.optionChip,
                    promptForm.topicCategory === entry.category &&
                      styles.optionChipActive
                  ]}
                  onPress={() =>
                    updatePromptForm(prompt.id, (current) =>
                      updateTopicSelection(topicCatalog, current, entry.category)
                    )
                  }
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      promptForm.topicCategory === entry.category &&
                        styles.optionChipTextActive
                    ]}
                  >
                    {entry.category}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>

          <Field label="세부 주제">
            <AppTextInput
              style={styles.input}
              value={promptForm.topicDetail}
              onChangeText={(value) =>
                updatePromptForm(prompt.id, (current) => ({
                  ...current,
                  topicDetail: value
                }))
              }
              placeholder="예: Free Time at Home"
              placeholderTextColor="#AE9A87"
            />
            <View style={styles.chipRow}>
              {availableDetails.map((detail) => (
                <Pressable
                  key={detail}
                  style={[
                    styles.optionChip,
                    promptForm.topicDetail === detail && styles.optionChipActive
                  ]}
                  onPress={() =>
                    updatePromptForm(prompt.id, (current) => ({
                      ...current,
                      topicDetail: detail
                    }))
                  }
                >
                  <Text
                    style={[
                      styles.optionChipText,
                      promptForm.topicDetail === detail && styles.optionChipTextActive
                    ]}
                  >
                    {detail}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>

          <Field label="난이도">
            <View style={styles.chipRow}>
              {PROMPT_DIFFICULTY_OPTIONS.map((difficulty) => {
                const isActive = promptForm.difficulty === difficulty;
                return (
                  <Pressable
                    key={difficulty}
                    style={[
                      styles.optionChip,
                      isActive && styles.optionChipActive
                    ]}
                    onPress={() =>
                      updatePromptForm(prompt.id, (current) => ({
                        ...current,
                        difficulty
                      }))
                    }
                  >
                    <Text
                      style={[
                        styles.optionChipText,
                        isActive && styles.optionChipTextActive
                      ]}
                    >
                      {getDifficultyLabel(difficulty)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>

          <Field label="정렬 순서">
            <AppTextInput
              style={styles.input}
              value={String(promptForm.displayOrder)}
              onChangeText={(value) =>
                updatePromptForm(prompt.id, (current) => ({
                  ...current,
                  displayOrder: Number(value.replace(/[^0-9-]/g, "")) || 0
                }))
              }
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor="#AE9A87"
            />
          </Field>

          <Field label="영어 질문">
            <AppTextInput
              style={[styles.input, styles.textarea]}
              value={promptForm.questionEn}
              onChangeText={(value) =>
                updatePromptForm(prompt.id, (current) => ({
                  ...current,
                  questionEn: value
                }))
              }
              placeholder="영어 질문을 입력해 주세요."
              placeholderTextColor="#AE9A87"
              multiline
              textAlignVertical="top"
            />
          </Field>

          <Field label="한국어 질문">
            <AppTextInput
              style={[styles.input, styles.textarea]}
              value={promptForm.questionKo}
              onChangeText={(value) =>
                updatePromptForm(prompt.id, (current) => ({
                  ...current,
                  questionKo: value
                }))
              }
              placeholder="한국어 질문을 입력해 주세요."
              placeholderTextColor="#AE9A87"
              multiline
              textAlignVertical="top"
            />
          </Field>

          <Field label="TIP">
            <AppTextInput
              style={[styles.input, styles.textareaSmall]}
              value={promptForm.tip}
              onChangeText={(value) =>
                updatePromptForm(prompt.id, (current) => ({
                  ...current,
                  tip: value
                }))
              }
              placeholder="가이드에 보일 TIP을 입력해 주세요."
              placeholderTextColor="#AE9A87"
              multiline
              textAlignVertical="top"
            />
          </Field>

          <View style={styles.chipSplitRow}>
            <Text style={styles.fieldLabel}>활성 상태</Text>
            <View style={styles.chipRow}>
              <Pressable
                style={[
                  styles.optionChip,
                  promptForm.active && styles.optionChipActive
                ]}
                onPress={() =>
                  updatePromptForm(prompt.id, (current) => ({
                    ...current,
                    active: true
                  }))
                }
              >
                <Text
                  style={[
                    styles.optionChipText,
                    promptForm.active && styles.optionChipTextActive
                  ]}
                >
                  활성
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.optionChip,
                  !promptForm.active && styles.optionChipActive
                ]}
                onPress={() =>
                  updatePromptForm(prompt.id, (current) => ({
                    ...current,
                    active: false
                  }))
                }
              >
                <Text
                  style={[
                    styles.optionChipText,
                    !promptForm.active && styles.optionChipTextActive
                  ]}
                >
                  비활성
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.advancedPanel}>
            <Text style={styles.advancedTitle}>코치 프로필</Text>

            <Field label="Primary Category">
              <AppTextInput
                style={styles.input}
                value={promptForm.coachProfile?.primaryCategory ?? ""}
                onChangeText={(value) =>
                  updatePromptCoachProfile(prompt.id, (current) => ({
                    ...current,
                    primaryCategory: value
                  }))
                }
                placeholder="GENERAL"
                placeholderTextColor="#AE9A87"
              />
            </Field>

            <Field label="Starter Style">
              <AppTextInput
                style={styles.input}
                value={promptForm.coachProfile?.starterStyle ?? ""}
                onChangeText={(value) =>
                  updatePromptCoachProfile(prompt.id, (current) => ({
                    ...current,
                    starterStyle: value
                  }))
                }
                placeholder="DIRECT"
                placeholderTextColor="#AE9A87"
              />
            </Field>

            <Field label="Secondary Categories">
              <AppTextInput
                style={styles.input}
                value={formatListInput(promptForm.coachProfile?.secondaryCategories)}
                onChangeText={(value) =>
                  updatePromptCoachProfile(prompt.id, (current) => ({
                    ...current,
                    secondaryCategories: parseListInput(value)
                  }))
                }
                placeholder="comma separated"
                placeholderTextColor="#AE9A87"
              />
            </Field>

            <Field label="Preferred Expression Families">
              <AppTextInput
                style={styles.input}
                value={formatListInput(
                  promptForm.coachProfile?.preferredExpressionFamilies
                )}
                onChangeText={(value) =>
                  updatePromptCoachProfile(prompt.id, (current) => ({
                    ...current,
                    preferredExpressionFamilies: parseListInput(value)
                  }))
                }
                placeholder="comma separated"
                placeholderTextColor="#AE9A87"
              />
            </Field>

            <Field label="Avoid Families">
              <AppTextInput
                style={styles.input}
                value={formatListInput(promptForm.coachProfile?.avoidFamilies)}
                onChangeText={(value) =>
                  updatePromptCoachProfile(prompt.id, (current) => ({
                    ...current,
                    avoidFamilies: parseListInput(value)
                  }))
                }
                placeholder="comma separated"
                placeholderTextColor="#AE9A87"
              />
            </Field>

            <Field label="Notes">
              <AppTextInput
                style={[styles.input, styles.textareaSmall]}
                value={promptForm.coachProfile?.notes ?? ""}
                onChangeText={(value) =>
                  updatePromptCoachProfile(prompt.id, (current) => ({
                    ...current,
                    notes: value
                  }))
                }
                placeholder="코치 프로필 메모"
                placeholderTextColor="#AE9A87"
                multiline
                textAlignVertical="top"
              />
            </Field>
          </View>

          <View style={styles.editorActions}>
            <Pressable
              style={[
                styles.primaryButton,
                isActionPending(`save-prompt:${prompt.id}`) && styles.disabledButton
              ]}
              onPress={() => void handleSavePrompt(prompt.id)}
              disabled={isActionPending(`save-prompt:${prompt.id}`)}
            >
              {isActionPending(`save-prompt:${prompt.id}`) ? (
                <ActivityIndicator color="#232128" />
              ) : (
                <Text style={styles.primaryButtonText}>질문 저장</Text>
              )}
            </Pressable>

            <Pressable
              style={[
                styles.ghostButton,
                isActionPending(`delete-prompt:${prompt.id}`) && styles.disabledButton
              ]}
              onPress={() => handleDeactivatePrompt(prompt.id)}
              disabled={isActionPending(`delete-prompt:${prompt.id}`)}
            >
              <Text style={styles.ghostButtonText}>비활성화</Text>
            </Pressable>
          </View>

          <View style={styles.hintSection}>
            <Text style={styles.hintSectionTitle}>힌트 관리</Text>

            {prompt.hints.length ? (
              prompt.hints.map((hint) => (
                <AdminHintEditor
                  key={hint.id}
                  promptId={prompt.id}
                  hint={hint}
                  controller={controller}
                />
              ))
            ) : (
              <View style={styles.emptyInnerCard}>
                <Text style={styles.emptyInnerText}>아직 등록된 힌트가 없어요.</Text>
              </View>
            )}

            <AdminNewHintForm promptId={prompt.id} controller={controller} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
