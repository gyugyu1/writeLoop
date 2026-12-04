import { ActivityIndicator, Pressable, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import {
  HINT_TYPE_OPTIONS,
  emptyHintForm,
  formatHintItemsInput,
  parseHintItemsInput
} from "./admin-forms";
import { Field } from "./admin-primitives";
import { styles } from "./admin-styles";
import type { AdminPromptsController } from "./use-admin-prompts";

export function AdminNewHintForm({
  promptId,
  controller
}: {
  promptId: string;
  controller: AdminPromptsController;
}) {
  const { newHintForms, updateNewHintForm, isActionPending, handleCreateHint } = controller;

  return (
    <View style={styles.newHintCard}>
      <Text style={styles.newHintTitle}>새 힌트 추가</Text>

      <Field label="힌트 타입">
        <View style={styles.chipRow}>
          {HINT_TYPE_OPTIONS.map((hintType) => {
            const isActive =
              (newHintForms[promptId] ?? emptyHintForm).hintType === hintType;
            return (
              <Pressable
                key={hintType}
                style={[
                  styles.optionChip,
                  isActive && styles.optionChipActive
                ]}
                onPress={() =>
                  updateNewHintForm(promptId, (current) => ({
                    ...current,
                    hintType
                  }))
                }
              >
                <Text
                  style={[
                    styles.optionChipText,
                    isActive && styles.optionChipTextActive
                  ]}
                >
                  {hintType}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Field>

      <Field label="제목">
        <AppTextInput
          style={styles.input}
          value={(newHintForms[promptId] ?? emptyHintForm).title ?? ""}
          onChangeText={(value) =>
            updateNewHintForm(promptId, (current) => ({
              ...current,
              title: value
            }))
          }
          placeholder="비워두면 자동 제목이 들어가요."
          placeholderTextColor="#AE9A87"
        />
      </Field>

      <Field label="정렬 순서">
        <AppTextInput
          style={styles.input}
          value={String(
            (newHintForms[promptId] ?? emptyHintForm).displayOrder
          )}
          onChangeText={(value) =>
            updateNewHintForm(promptId, (current) => ({
              ...current,
              displayOrder: Number(value.replace(/[^0-9-]/g, "")) || 0
            }))
          }
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor="#AE9A87"
        />
      </Field>

      <Field label="힌트 내용" helper="한 줄에 하나씩 입력해 주세요.">
        <AppTextInput
          style={[styles.input, styles.textareaTall]}
          value={formatHintItemsInput(
            (newHintForms[promptId] ?? emptyHintForm).items
          )}
          onChangeText={(value) =>
            updateNewHintForm(promptId, (current) => ({
              ...current,
              items: parseHintItemsInput(value)
            }))
          }
          placeholder={"첫 번째 힌트\n두 번째 힌트"}
          placeholderTextColor="#AE9A87"
          multiline
          textAlignVertical="top"
        />
      </Field>

      <View style={styles.editorActions}>
        <Pressable
          style={[
            styles.primaryButton,
            isActionPending(`create-hint:${promptId}`) &&
              styles.disabledButton
          ]}
          onPress={() => void handleCreateHint(promptId)}
          disabled={isActionPending(`create-hint:${promptId}`)}
        >
          {isActionPending(`create-hint:${promptId}`) ? (
            <ActivityIndicator color="#232128" />
          ) : (
            <Text style={styles.primaryButtonText}>힌트 추가</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
