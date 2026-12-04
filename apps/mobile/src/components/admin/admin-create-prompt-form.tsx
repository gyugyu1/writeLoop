import { ActivityIndicator, Pressable, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import { getDifficultyLabel } from "./admin-format";
import {
  PROMPT_DIFFICULTY_OPTIONS,
  emptyCoachProfile,
  formatListInput,
  getPromptTopicDetails,
  parseListInput,
  updateTopicSelection
} from "./admin-forms";
import { Field } from "./admin-primitives";
import { styles } from "./admin-styles";
import type { AdminPromptsController } from "./use-admin-prompts";

export function AdminCreatePromptForm({ controller }: { controller: AdminPromptsController }) {
  const {
    topicCatalog,
    newPromptForm,
    setNewPromptForm,
    setIsCreatePromptOpen,
    isActionPending,
    resetNewPromptForm,
    handleCreatePrompt
  } = controller;

  return (
    <View style={styles.editorCard}>
      <Text style={styles.editorTitle}>새 질문 만들기</Text>

      <Field label="주제 카테고리">
        <AppTextInput
          style={styles.input}
          value={newPromptForm.topicCategory}
          onChangeText={(value) =>
            setNewPromptForm((current) => ({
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
                newPromptForm.topicCategory === entry.category && styles.optionChipActive
              ]}
              onPress={() =>
                setNewPromptForm((current) =>
                  updateTopicSelection(topicCatalog, current, entry.category)
                )
              }
            >
              <Text
                style={[
                  styles.optionChipText,
                  newPromptForm.topicCategory === entry.category &&
                    styles.optionChipTextActive
                ]}
              >
                {entry.category}
              </Text>
            </Pressable>
          ))}
        </View>
      </Field>

      <Field
        label="세부 주제"
        helper={
          newPromptForm.topicCategory
            ? "선택한 카테고리에 맞는 detail만 저장할 수 있어요."
            : "먼저 카테고리를 고르면 detail 추천이 나와요."
        }
      >
        <AppTextInput
          style={styles.input}
          value={newPromptForm.topicDetail}
          onChangeText={(value) =>
            setNewPromptForm((current) => ({
              ...current,
              topicDetail: value
            }))
          }
          placeholder="예: Free Time at Home"
          placeholderTextColor="#AE9A87"
        />
        <View style={styles.chipRow}>
          {getPromptTopicDetails(topicCatalog, newPromptForm.topicCategory).map((detail) => (
            <Pressable
              key={detail}
              style={[
                styles.optionChip,
                newPromptForm.topicDetail === detail && styles.optionChipActive
              ]}
              onPress={() =>
                setNewPromptForm((current) => ({
                  ...current,
                  topicDetail: detail
                }))
              }
            >
              <Text
                style={[
                  styles.optionChipText,
                  newPromptForm.topicDetail === detail && styles.optionChipTextActive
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
            const isActive = newPromptForm.difficulty === difficulty;
            return (
              <Pressable
                key={difficulty}
                style={[styles.optionChip, isActive && styles.optionChipActive]}
                onPress={() =>
                  setNewPromptForm((current) => ({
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
          value={String(newPromptForm.displayOrder)}
          onChangeText={(value) =>
            setNewPromptForm((current) => ({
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
          value={newPromptForm.questionEn}
          onChangeText={(value) =>
            setNewPromptForm((current) => ({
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
          value={newPromptForm.questionKo}
          onChangeText={(value) =>
            setNewPromptForm((current) => ({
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
          value={newPromptForm.tip}
          onChangeText={(value) =>
            setNewPromptForm((current) => ({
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

      <View style={styles.advancedPanel}>
        <Text style={styles.advancedTitle}>코치 프로필</Text>

        <Field label="Primary Category">
          <AppTextInput
            style={styles.input}
            value={newPromptForm.coachProfile?.primaryCategory ?? ""}
            onChangeText={(value) =>
              setNewPromptForm((current) => ({
                ...current,
                coachProfile: {
                  ...(current.coachProfile ?? { ...emptyCoachProfile }),
                  primaryCategory: value
                }
              }))
            }
            placeholder="GENERAL"
            placeholderTextColor="#AE9A87"
          />
        </Field>

        <Field label="Starter Style">
          <AppTextInput
            style={styles.input}
            value={newPromptForm.coachProfile?.starterStyle ?? ""}
            onChangeText={(value) =>
              setNewPromptForm((current) => ({
                ...current,
                coachProfile: {
                  ...(current.coachProfile ?? { ...emptyCoachProfile }),
                  starterStyle: value
                }
              }))
            }
            placeholder="DIRECT"
            placeholderTextColor="#AE9A87"
          />
        </Field>

        <Field label="Secondary Categories">
          <AppTextInput
            style={styles.input}
            value={formatListInput(newPromptForm.coachProfile?.secondaryCategories)}
            onChangeText={(value) =>
              setNewPromptForm((current) => ({
                ...current,
                coachProfile: {
                  ...(current.coachProfile ?? { ...emptyCoachProfile }),
                  secondaryCategories: parseListInput(value)
                }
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
              newPromptForm.coachProfile?.preferredExpressionFamilies
            )}
            onChangeText={(value) =>
              setNewPromptForm((current) => ({
                ...current,
                coachProfile: {
                  ...(current.coachProfile ?? { ...emptyCoachProfile }),
                  preferredExpressionFamilies: parseListInput(value)
                }
              }))
            }
            placeholder="comma separated"
            placeholderTextColor="#AE9A87"
          />
        </Field>

        <Field label="Avoid Families">
          <AppTextInput
            style={styles.input}
            value={formatListInput(newPromptForm.coachProfile?.avoidFamilies)}
            onChangeText={(value) =>
              setNewPromptForm((current) => ({
                ...current,
                coachProfile: {
                  ...(current.coachProfile ?? { ...emptyCoachProfile }),
                  avoidFamilies: parseListInput(value)
                }
              }))
            }
            placeholder="comma separated"
            placeholderTextColor="#AE9A87"
          />
        </Field>

        <Field label="Notes">
          <AppTextInput
            style={[styles.input, styles.textareaSmall]}
            value={newPromptForm.coachProfile?.notes ?? ""}
            onChangeText={(value) =>
              setNewPromptForm((current) => ({
                ...current,
                coachProfile: {
                  ...(current.coachProfile ?? { ...emptyCoachProfile }),
                  notes: value
                }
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
            isActionPending("create-prompt") && styles.disabledButton
          ]}
          onPress={() => void handleCreatePrompt()}
          disabled={isActionPending("create-prompt")}
        >
          {isActionPending("create-prompt") ? (
            <ActivityIndicator color="#232128" />
          ) : (
            <Text style={styles.primaryButtonText}>질문 추가</Text>
          )}
        </Pressable>

        <Pressable
          style={styles.ghostButton}
          onPress={() => {
            resetNewPromptForm();
            setIsCreatePromptOpen(false);
          }}
        >
          <Text style={styles.ghostButtonText}>취소</Text>
        </Pressable>
      </View>
    </View>
  );
}
