import { ScrollView, Pressable, StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import PillButton from "@/components/loop-card/pill-button";
import { CONTENT_MAX, CONTENT_MIN, DAILY_LIMIT, TITLE_MAX, TITLE_MIN, checkSuggestionDraft } from "@/lib/suggestion-board";
import type { SuggestionDraft } from "@/lib/types";
import { fontFamilyFor } from "@/theme/fonts";
import { colors, inputFrame, inputLineFrame, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

type Props = {
  draft: SuggestionDraft;
  onChange: (draft: SuggestionDraft) => void;
  submitting: boolean;
  /** 보내기에 실패했을 때의 안내(글은 그대로 남는다) */
  error: string;
  onSubmit: () => void;
};

const NAME_OPTIONS = [
  { anonymous: false, label: "닉네임 공개", hint: "내 닉네임이 보여요" },
  { anonymous: true, label: "익명 (마을 주민)", hint: "마을 주민으로 보여요" }
] as const;

/** 건의 쓰기 화면. 게시판 시트 안에서 목록과 바꿔 보인다 */
export default function SuggestionCompose({ draft, onChange, submitting, error, onSubmit }: Props) {
  const check = checkSuggestionDraft(draft);
  return (
    <View style={styles.root}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.field}>
          <Text style={styles.label}>제목</Text>
          <AppTextInput
            accessibilityLabel="건의 제목"
            placeholder="마을에 바라는 점을 한 줄로 적어 주세요"
            placeholderTextColor={colors.inkMute}
            value={draft.title}
            onChangeText={(title) => onChange({ ...draft, title })}
            editable={!submitting}
            style={styles.titleInput}
          />
          <Text style={[styles.counter, draft.title.length > 0 && !check.titleOk && styles.counterBad]} accessibilityLiveRegion="polite">
            {check.titleCount}/{TITLE_MAX}자 · {TITLE_MIN}자 이상
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>내용</Text>
          <AppTextInput
            accessibilityLabel="건의 내용"
            placeholder="어떤 점이 바뀌면 좋을지 자세히 적어 주세요"
            placeholderTextColor={colors.inkMute}
            value={draft.content}
            onChangeText={(content) => onChange({ ...draft, content })}
            editable={!submitting}
            multiline
            textAlignVertical="top"
            style={styles.contentInput}
          />
          <Text style={[styles.counter, draft.content.length > 0 && !check.contentOk && styles.counterBad]} accessibilityLiveRegion="polite">
            {check.contentCount}/{CONTENT_MAX}자 · {CONTENT_MIN}자 이상
          </Text>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>작성자 표시</Text>
          <View accessibilityRole="radiogroup" style={styles.nameRow}>
            {NAME_OPTIONS.map((option) => {
              const selected = draft.anonymous === option.anonymous;
              return (
                <Pressable
                  key={option.label}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityHint={option.hint}
                  accessibilityState={{ selected, checked: selected, disabled: submitting }}
                  disabled={submitting}
                  onPress={() => onChange({ ...draft, anonymous: option.anonymous })}
                  style={({ pressed }) => [styles.nameOption, selected && styles.nameOptionOn, pressed && styles.pressed]}
                >
                  <Text style={[styles.nameText, selected && styles.nameTextOn]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.caption}>{draft.anonymous ? "다른 사람에게는 '마을 주민'으로 보여요." : "다른 사람에게 내 닉네임이 보여요."}</Text>
        </View>

        <View style={styles.hint}>
          <Text style={styles.hintText}>개발자가 글을 하나하나 읽어요. 도움이 된 제안에는 작은 선물이 찾아갈 수도 있어요.</Text>
        </View>
        <Text style={styles.caption}>하루에 {DAILY_LIMIT}번까지 남길 수 있어요. 남긴 글은 모든 마을 주민이 볼 수 있어요.</Text>
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      </ScrollView>
      <PillButton label="건의 남기기" variant="primary" size="large" disabled={!check.valid} loading={submitting} onPress={onSubmit} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, gap: space.md },
  content: { gap: space.lg, paddingBottom: space.sm },
  field: { gap: space.xs },
  label: { ...type.label, fontFamily: fontFamilyFor("700"), color: colors.ink },
  titleInput: { ...inputLineFrame, ...type.body, color: colors.ink, minHeight: minTouch, paddingHorizontal: space.md },
  contentInput: { ...inputFrame, ...type.body, color: colors.ink, minHeight: 140, paddingHorizontal: space.md, paddingVertical: space.md },
  counter: { ...type.caption, color: colors.inkMute, textAlign: "right" },
  counterBad: { color: colors.removed },
  nameRow: { flexDirection: "row", gap: space.sm },
  nameOption: {
    flex: 1,
    minHeight: minTouch,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel
  },
  nameOptionOn: { backgroundColor: colors.ink },
  nameText: { ...type.button, color: colors.ink, textAlign: "center" },
  nameTextOn: { color: colors.panel },
  caption: { ...type.caption, color: colors.inkSoft },
  hint: { backgroundColor: colors.highlight, borderRadius: radius.field, paddingVertical: space.md, paddingHorizontal: space.lg },
  hintText: { ...type.label, fontFamily: fontFamilyFor("500"), color: colors.ink },
  error: { ...type.label, color: colors.removed },
  pressed: { transform: [{ scale: 0.98 }] }
});
