import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import PillButton from "@/components/loop-card/pill-button";
import type { WeeklyLetter } from "@/lib/api";
import { colors, radius, space, type } from "@/theme/loop-card";
import { PostcardExpression } from "./postcard-expression";
import { useNpcSavedExpressions } from "./use-npc-saved-expressions";

type Props = { userId: number; week: string; load: (week: string) => Promise<WeeklyLetter>; mailbox?: boolean };

export function WeeklyLetterReader({ userId, week, load, mailbox = false }: Props) {
  const [letter, setLetter] = useState<WeeklyLetter | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const saves = useNpcSavedExpressions(userId, "WEEKLY_LETTER");
  useEffect(() => {
    let active = true;
    setFailed(false);
    setLetter(null);
    void load(week).then(result => { if (active) setLetter(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [week, load, attempt]);

  if (failed) return <View style={styles.section}>
    <Text style={styles.body} accessibilityLiveRegion="polite">편지를 열지 못했어요. 잠시 후 다시 열어 주세요.</Text>
    <PillButton label="다시 열기" onPress={() => setAttempt(value => value + 1)} />
  </View>;
  if (!letter) return <ActivityIndicator accessibilityLabel="주간 편지 여는 중" color={colors.ink} />;

  return <View style={styles.page}>
    <Text style={styles.caption}>{week} 주간 · 라룹이 보냄</Text>
    <Text accessibilityRole="header" style={styles.title}>{letter.headlineKo}</Text>
    {letter.greetingKo ? <Text style={styles.body}>{letter.greetingKo}</Text> : null}
    {letter.bestLines.length ? <View style={styles.section}>
      <Text style={styles.heading}>이번 주 빛난 내 문장</Text>
      {letter.bestLines.map((line, index) => <View key={index} style={styles.quote}>
        <Text style={styles.english}>{line.sentenceEn}</Text>
        {line.sourceLabelKo ? <Text style={styles.caption}>{line.sourceLabelKo}</Text> : null}
        {line.praiseKo ? <Text style={styles.body}>{line.praiseKo}</Text> : null}
      </View>)}
    </View> : null}
    {letter.gentleHabitKo ? <Text style={styles.body}>{letter.gentleHabitKo}</Text> : null}
    {letter.gentleHabitExampleEn ? <Text style={styles.english}>{letter.gentleHabitExampleEn}</Text> : null}
    {letter.masteredExpressions.length ? <View style={styles.section}>
      <Text style={styles.heading}>내 것이 된 표현</Text>
      <Text style={styles.body}>{letter.masteredExpressions.join(" · ")}</Text>
    </View> : null}
    {letter.suggestedExpression ? <View style={styles.section}>
      <Text style={styles.heading}>다음 주에 써 볼 표현</Text>
      <PostcardExpression expanded suggestion={letter.suggestedExpression} saves={saves} />
    </View> : null}
    {letter.closingKo ? <Text style={styles.body}>{letter.closingKo}</Text> : null}
    {mailbox && (letter.loopReward?.earned ?? 0) > 0 ?
      <Text accessibilityLiveRegion="polite" style={styles.caption}>편지와 함께 작은 답례를 보냈어요.</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  page: { backgroundColor: colors.paper, borderRadius: radius.field, padding: space.lg, gap: space.md },
  section: { gap: space.sm },
  quote: { borderLeftWidth: 2, borderColor: colors.sunken, paddingLeft: space.md, gap: space.xs },
  caption: { ...type.caption, color: colors.inkSoft },
  title: { ...type.mission, color: colors.ink },
  heading: { ...type.title, color: colors.ink },
  english: { ...type.question, color: colors.ink },
  body: { ...type.body, color: colors.ink }
});
