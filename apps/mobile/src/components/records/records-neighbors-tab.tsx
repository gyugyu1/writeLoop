import { ActivityIndicator, Text, View } from "react-native";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import {
  NpcEpisodeNote, NpcExpressionHints, NpcMissionConversation, npcExpressionHints
} from "@/components/npc-mission-conversation";
import { npcImpressionLine } from "@/lib/npc-friendship";
import { formatNowInEnglishDateLabel } from "@/lib/now-in-english";
import { colors } from "@/theme/loop-card";
import { styles } from "./records-styles";
import type { useNpcMissionRecords } from "./use-npc-mission-records";

type Props = ReturnType<typeof useNpcMissionRecords> & {
  /** 마을 이웃 수첩(이웃 도감·우표북·받은 엽서함) 창을 연다 */
  onOpenNotebook: () => void;
};

export function RecordsNeighborsTab({ onOpenNotebook, ...records }: Props) {
  return (
    <View style={styles.dateFeed}>
      <PillButton label="이웃 수첩 · 우표북" onPress={onOpenNotebook} accessibilityHint="이웃 도감, 우표북, 받은 엽서함을 열어요" />
      <NeighborsBody {...records} />
    </View>
  );
}

function NeighborsBody({ groups, loading, error, refresh }: ReturnType<typeof useNpcMissionRecords>) {
  if (loading) return <ActivityIndicator accessibilityLabel="이웃 대화 불러오는 중" color={colors.ink} />;
  if (error) return (
    <Panel tone="flat">
      <Text accessibilityLiveRegion="polite" style={styles.errorText}>{error}</Text>
      <PillButton label="다시 불러오기" onPress={refresh} />
    </Panel>
  );
  if (!groups.length) return (
    <Panel tone="flat">
      <Text style={styles.dateTitle}>아직 이웃과 나눈 대화가 없어요</Text>
      <Text style={styles.dateMeta}>마을에서 이웃에게 영어로 답장하면 여기에 대화가 남아요.</Text>
    </Panel>
  );
  return (
    <View style={styles.dateFeed}>
      {groups.map(([date, sessions]) => (
        <View key={date} style={styles.dateFeed}>
          <Text accessibilityRole="header" style={styles.dateTitle}>{formatNowInEnglishDateLabel(date)}</Text>
          {sessions.map((session) => (
            <Panel key={session.sessionId} tone="flat">
              <Text style={styles.dateMeta}>{session.npcName} · {session.npcRoleKo}</Text>
              {session.friendship || session.relationshipImpressionKo ? (
                <Text testID={`records-neighbor-impression-${session.sessionId}`} style={styles.dateMeta}>
                  {npcImpressionLine({ serverLine: session.relationshipImpressionKo, tone: session.relationshipTone, level: session.friendship?.level ?? 1 })}
                </Text>
              ) : null}
              <NpcEpisodeNote session={session} />
              <Text accessibilityRole="header" style={styles.diaryRecordTitle}>{session.missionTitleKo}</Text>
              <NpcExpressionHints hints={npcExpressionHints(session)} />
              <NpcMissionConversation session={session} />
            </Panel>
          ))}
        </View>
      ))}
    </View>
  );
}
