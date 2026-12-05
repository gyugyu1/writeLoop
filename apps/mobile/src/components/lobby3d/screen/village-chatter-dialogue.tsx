import { memo, useCallback, useEffect, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { NEXT_PAGE_LABEL, useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { TranslationToggle } from "@/components/translation-toggle";
import { cancelNpcVoice, isEmphasizedChar, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import type { NeighborId } from "@/lib/lobby3d/neighbor-house";
import type { ChatterEpisode } from "@/lib/lobby3d/village-npc-chatter";
import { NPC_DIALOGUE_TITLES } from "@/lib/npc-dialogue";
import { colors, space, type } from "@/theme/loop-card";

/** 엿듣는 수다: 누른 이웃(tapped)과 상대(partner), 대본, 열 때마다 바뀌는 key(바뀌면 첫 턴부터 다시). */
export interface ChatterTalk {
  tapped: NeighborId;
  partner: NeighborId;
  episode: ChatterEpisode;
  key: number;
}

/** 마지막 턴 뒤 선택지 글: 누른 이웃과 1:1로 이어 말하기, 그만 듣기. */
export const chatterTalkToLabel = (id: NeighborId) => `${NPC_DIALOGUE_TITLES[id]}에게 말 걸기`;
export const CHATTER_STOP_LABEL = "그만 듣기";

/**
 * 마을 산책 이웃 둘의 수다를 엿들을 때 화면 아래에 뜨는 동물의 숲 대화창(LLM 없이 앱에 든 대본).
 * 턴마다 말하는 이웃의 이름표(이름만)·시그니처 색·말소리 블립이 바뀌고, 40ms 타자기·페이지 넘김·번역 보기(턴·페이지마다 닫힘)를 쓴다.
 * 턴이 바뀔 때마다 onSpeaker로 화자를 알려 3D에서 말하는 쪽이 수다(Talk) 동작을 한다.
 * 마지막 턴이 다 나오면 오른쪽 위 선택지 말풍선에 '<누른 이웃>에게 말 걸기'(1:1 대화로)와 '그만 듣기'를 띄운다.
 */
export const VillageChatterDialogue = memo(function VillageChatterDialogue({
  talk,
  bottomInset,
  reduceMotion,
  onSpeaker,
  onTalkTo,
  onClose
}: {
  talk: ChatterTalk | null;
  bottomInset: number;
  reduceMotion: boolean;
  onSpeaker: (id: NeighborId) => void;
  onTalkTo: () => void;
  onClose: () => void;
}) {
  const { shown, progress } = useOverlayTransition(talk, reduceMotion, 220);
  const [cursor, setCursor] = useState({ key: -1, turn: 0 });
  const turns = shown?.episode.turns ?? [];
  const turnIndex = shown && cursor.key === shown.key ? Math.min(cursor.turn, turns.length - 1) : 0;
  const turn = turns[turnIndex];
  const lastTurn = turnIndex >= turns.length - 1;
  const lineKey = shown ? `${shown.episode.id}:${shown.key}:${turnIndex}` : "";
  const pager = useDialoguePages(lineKey, turn?.en ?? "", turn?.ko);
  const active = talk !== null;
  const speaker = turn?.speaker ?? null;
  // 열릴 때 두 이웃의 블립 플레이어를 미리 만들어 첫 글자부터 울리게 한다
  const tapped = talk?.tapped ?? null;
  const partner = talk?.partner ?? null;
  useEffect(() => {
    if (tapped) preloadNpcVoice(tapped);
    if (partner) preloadNpcVoice(partner);
  }, [tapped, partner]);
  // 턴이 바뀌면 화자를 3D에 알린다(말하는 쪽이 수다 동작)
  useEffect(() => {
    if (active && speaker) onSpeaker(speaker);
  }, [active, speaker, lineKey, onSpeaker]);
  useEffect(() => {
    if (!active || pager.reveal.done) cancelNpcVoice();
  }, [active, pager.reveal.done]);
  useEffect(() => cancelNpcVoice, [pager.pageKey]);
  const onTypedChar = useCallback((char: string, index: number, text: string) => {
    if (active && speaker) playNpcCharBlip(speaker, char, isEmphasizedChar(text, index));
  }, [active, speaker]);
  const nextTurn = useCallback(() => {
    if (shown) setCursor({ key: shown.key, turn: turnIndex + 1 });
  }, [shown, turnIndex]);
  if (!shown || !turn) return null;
  // 이 턴을 다 보였고 다음 턴이 있으면 누르면 다음 화자로 넘어간다
  const moreTurns = pager.allDone && !lastTurn;
  const onPress = moreTurns ? nextTurn : pager.onPress;
  const pressLabel = moreTurns ? NEXT_PAGE_LABEL : pager.pressLabel;
  const finished = pager.allDone && lastTurn;
  const choices: DialogueChoice[] = [
    { label: chatterTalkToLabel(shown.tapped), onPress: onTalkTo, primary: true, testID: "chatter-talk-to" },
    { label: CHATTER_STOP_LABEL, onPress: onClose, accessibilityLabel: "수다 그만 듣기", testID: "chatter-stop" }
  ];
  return (
    <Animated.View
      testID="village-chatter-dialogue"
      pointerEvents={active ? "box-none" : "none"}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? "auto" : "no-hide-descendants"}
      accessibilityViewIsModal={active}
      style={[styles.root, fadeSlide(progress, 24)]}
    >
      {finished ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} /> : null}
      <NpcDialogueBox npc={turn.speaker} title={NPC_DIALOGUE_TITLES[turn.speaker]} modal={false}
        onPress={onPress} pressLabel={pressLabel}
        indicator={pager.hasNext || moreTurns} dockStyle={{ paddingBottom: bottomInset + space.sm, maxHeight: "42%" }} scrollKey={pager.pageKey}>
        <View style={styles.speech} accessibilityLiveRegion="polite">
          <TypewriterText key={`${pager.pageKey}:en`} text={pager.page.en} skip={pager.reveal.skipped}
            onDone={pager.reveal.markDone} onChar={pager.reveal.done ? undefined : onTypedChar} style={styles.english} />
          <TranslationToggle key={`${pager.pageKey}:ko`} translation={pager.page.ko} />
        </View>
      </NpcDialogueBox>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, bottom: 0 },
  speech: { gap: space.sm, paddingBottom: space.xs, minHeight: 72 },
  english: { ...type.question, fontSize: 18, lineHeight: 26, color: colors.ink }
});
