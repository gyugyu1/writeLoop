import { ActivityIndicator, Pressable, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import type { AdminPromptHint } from "@/lib/types";
import {
  HINT_TYPE_OPTIONS,
  formatHintItemsInput,
  parseHintItemsInput,
  toHintForm
} from "./admin-forms";
import { Field } from "./admin-primitives";
import { styles } from "./admin-styles";
import type { AdminPromptsController } from "./use-admin-prompts";

export function AdminHintEditor({
  promptId,
  hint,
  controller
}: {
  promptId: string;
  hint: AdminPromptHint;
  controller: AdminPromptsController;
}) {
  const { hintForms, updateHintForm, isActionPending, handleSaveHint, handleDeactivateHint } =
    controller;
  const hintForm = hintForms[hint.id] ?? toHintForm(hint);

  return (
    <View style={styles.hintCard}>
      <Text style={styles.hintCardTitle}>{hint.id}</Text>

      <Field label="힌트 타입">
        <View style={styles.chipRow}>
          {HINT_TYPE_OPTIONS.map((hintType) => {
            const isActive = hintForm.hintType === hintType;
            return (
              <Pressable
                key={hintType}
                style={[
                  styles.optionChip,
                  isActive && styles.optionChipActive
                ]}
                onPress={() =>
                  updateHintForm(hint.id, (current) => ({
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
          value={hintForm.title ?? ""}
          onChangeText={(value) =>
            updateHintForm(hint.id, (current) => ({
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
          value={String(hintForm.displayOrder)}
          onChangeText={(value) =>
            updateHintForm(hint.id, (current) => ({
              ...current,
              displayOrder:
                Number(value.replace(/[^0-9-]/g, "")) || 0
            }))
          }
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor="#AE9A87"
        />
      </Field>

      <Field label="활성 상태">
        <View style={styles.chipRow}>
          <Pressable
            style={[
              styles.optionChip,
              hintForm.active && styles.optionChipActive
            ]}
            onPress={() =>
              updateHintForm(hint.id, (current) => ({
                ...current,
                active: true
              }))
            }
          >
            <Text
              style={[
                styles.optionChipText,
                hintForm.active && styles.optionChipTextActive
              ]}
            >
              활성
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.optionChip,
              !hintForm.active && styles.optionChipActive
            ]}
            onPress={() =>
              updateHintForm(hint.id, (current) => ({
                ...current,
                active: false
              }))
            }
          >
            <Text
              style={[
                styles.optionChipText,
                !hintForm.active && styles.optionChipTextActive
              ]}
            >
              비활성
            </Text>
          </Pressable>
        </View>
      </Field>

      <Field label="힌트 내용" helper="한 줄에 하나씩 입력해 주세요.">
        <AppTextInput
          style={[styles.input, styles.textareaTall]}
          value={formatHintItemsInput(hintForm.items)}
          onChangeText={(value) =>
            updateHintForm(hint.id, (current) => ({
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
            isActionPending(`save-hint:${hint.id}`) &&
              styles.disabledButton
          ]}
          onPress={() => void handleSaveHint(promptId, hint.id)}
          disabled={isActionPending(`save-hint:${hint.id}`)}
        >
          {isActionPending(`save-hint:${hint.id}`) ? (
            <ActivityIndicator color="#232128" />
          ) : (
            <Text style={styles.primaryButtonText}>힌트 저장</Text>
          )}
        </Pressable>

        <Pressable
          style={[
            styles.ghostButton,
            isActionPending(`delete-hint:${hint.id}`) &&
              styles.disabledButton
          ]}
          onPress={() => handleDeactivateHint(promptId, hint.id)}
          disabled={isActionPending(`delete-hint:${hint.id}`)}
        >
          <Text style={styles.ghostButtonText}>비활성화</Text>
        </Pressable>
      </View>
    </View>
  );
}
