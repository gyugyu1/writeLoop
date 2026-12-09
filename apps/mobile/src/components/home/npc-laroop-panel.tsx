import { StyleSheet, Text, View } from "react-native";
import AppTextInput from "@/components/app-text-input";
import PillButton from "@/components/loop-card/pill-button";
import type { NpcLaroopChance } from "@/lib/types";
import { colors, inputFrame, radius, space, type } from "@/theme/loop-card";

export function NpcLaroopPanel({ chance, idea, onIdea, onIdeaFocus, busy, error, request }: {
  chance: NpcLaroopChance | null;
  idea: string;
  onIdea: (idea: string) => void;
  onIdeaFocus: () => void;
  busy: boolean;
  error: string;
  request: () => void;
}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.label}>라룹이</Text>
      {chance ? <>
        <Text style={styles.copy}>{chance.coachLineKo}</Text>
        {(["frames", "phrases"] as const).map(group => (
          <View key={group} style={styles.group}>
            <Text style={styles.label}>{group === "frames" ? "문장 틀" : "핵심 단어·구"}</Text>
            <View style={styles.chips}>
              {chance[group].map((chip, index) => (
                <View key={index} style={styles.chip}>
                  <Text style={styles.copy}>{chip.phrase}</Text>
                  <Text style={styles.meaning}>{chip.meaningKo}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </> : <>
        <Text style={styles.copy}>영어로 하고 싶은 말을 한국어로 적어 봐!</Text>
        <AppTextInput accessibilityLabel="라룹이에게 말할 한국어" placeholder="비워 두면 아이디어를 줄게!"
          value={idea} onChangeText={onIdea} onFocus={onIdeaFocus} editable={!busy} maxLength={200} style={styles.input} />
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <PillButton label={busy ? "귀띔을 생각하는 중…" : "귀띔 받기"} disabled={busy} onPress={request} />
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.sunken, padding: space.md, gap: space.sm, borderRadius: radius.field },
  label: { ...type.label, color: colors.ink },
  copy: { ...type.body, color: colors.ink },
  meaning: { ...type.caption, color: colors.inkSoft },
  group: { gap: space.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  chip: { flexShrink: 1, borderRadius: radius.field, backgroundColor: colors.paper, padding: space.sm },
  input: { ...inputFrame, ...type.body, padding: space.sm, color: colors.ink },
  error: { ...type.label, color: colors.removed }
});
