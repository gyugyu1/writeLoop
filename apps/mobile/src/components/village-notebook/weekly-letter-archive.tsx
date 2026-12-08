import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WeeklyLetterReader } from "@/components/home/weekly-letter-reader";
import PillButton from "@/components/loop-card/pill-button";
import { getWeeklyLetter, getWeeklyLetterArchive } from "@/lib/api";
import { colors, minTouch, radius, space, type } from "@/theme/loop-card";

export function WeeklyLetterArchive({ userId }: { userId: number }) {
  const [week, setWeek] = useState<string | null>(null);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getWeeklyLetterArchive>> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void getWeeklyLetterArchive().then(result => { if (active) setRows(result); }).catch((error) => {
      if (!active) return;
      if (error?.status === 404) setRows([]);
      else setFailed(true);
    });
    return () => { active = false; };
  }, [attempt]);
  if (week) return <View style={styles.list}>
    <PillButton label="편지 목록으로" onPress={() => setWeek(null)} />
    <WeeklyLetterReader key={week} userId={userId} week={week} load={getWeeklyLetter} />
  </View>;
  if (failed) return <PillButton label="편지 목록 다시 불러오기" onPress={() => setAttempt(n => n + 1)} />;
  if (!rows) return <ActivityIndicator accessibilityLabel="주간 편지함 불러오는 중" color={colors.ink} />;
  if (!rows.length) return <Text style={styles.detail}>열어 본 주간 편지가 여기에 모여요.</Text>;
  return <View style={styles.list}>{rows.map(row =>
    <Pressable key={row.weekStartDate} accessibilityRole="button" style={styles.row} onPress={() => setWeek(row.weekStartDate)}>
      <Text style={styles.detail}>{row.weekStartDate} 주간</Text>
      <Text style={styles.headline}>{row.headlineKo}</Text>
    </Pressable>)}</View>;
}
const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: { backgroundColor: colors.sunken, padding: space.md, borderRadius: radius.field, minHeight: minTouch },
  detail: { ...type.label, color: colors.inkSoft },
  headline: { ...type.title, color: colors.ink }
});
