import { memo, useCallback, useEffect, useMemo } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import { DialogueChoiceBubble, type DialogueChoice } from "@/components/dialogue/dialogue-choice-bubble";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { useDialoguePages } from "@/components/dialogue/use-dialogue-pages";
import { NpcDialogueBox } from "@/components/npc-dialogue-box";
import { cancelNpcVoice, isEmphasizedChar, playNpcCharBlip, preloadNpcVoice } from "@/lib/audio/npc-voice";
import { type PetButtonKind } from "@/lib/lobby3d/pet";
import { LAROOP_DIALOGUE_TITLE } from "@/lib/npc-dialogue";
import { colors, space, type } from "@/theme/loop-card";
import { type Store, type ViewState } from "./types";
import { useStore } from "./store";

/** 라룹이 대화창이 화면 아래에서 차지하는 높이 한도(가게 NPC 대화창과 같다. 대화 카메라는 PET_TALK_COVER만큼 비운다) */
const PET_DIALOGUE_MAX_HEIGHT = "42%";
/** 대화를 닫는 선택지의 화면 읽기 이름 */
export const PET_DIALOGUE_CLOSE_LABEL = "라룹이와 대화 닫기";

/** 라룹이 대사에 행동 버튼이 있으면 그 버튼(주)과 '지금은 안 할래', 없으면 '닫기' 하나. */
export function petDialogueChoices(
  button: ViewState["petButton"],
  onButton: (kind: PetButtonKind) => void,
  onClose: () => void
): DialogueChoice[] {
  if (button) {
    return [
      { label: button.label, onPress: () => onButton(button.kind), primary: true, testID: "pet-dialogue-action" },
      { label: "지금은 안 할래", onPress: onClose, accessibilityLabel: PET_DIALOGUE_CLOSE_LABEL }
    ];
  }
  return [{ label: "닫기", onPress: onClose, primary: true, accessibilityLabel: PET_DIALOGUE_CLOSE_LABEL }];
}

/**
 * 라룹이를 직접 눌러 건 대화(2인 확대 구도)에서 화면 아래에 뜨는 동물의 숲 대화창. 다른 NPC 대화창과 같이 둥근 판·이름표(라룹이 주황)에
 * 한 글자씩 나오는 대사(누르면 바로, 길면 페이지 넘김)를 두고, 다 나오면 오른쪽 위 선택지 말풍선에 행동(이어 쓰기 등)과 닫기가 뜬다.
 * 라룹이 대사는 한국어라 번역 칩은 없다. 평소(대화를 걸지 않은) 자동 한마디는 펫 머리 위 말풍선(LobbyBubbles)이 그대로 맡는다.
 * 라룹이 대사가 한 글자씩 찍힐 때마다 라룹이의 '뽁뽁뽁' 블립(npc-voice)을 낸다. 열릴 때 블립 플레이어를 미리 만들고, 누르거나(다 보임)
 * 대사가 바뀌거나 대화가 닫히면 켜진 소리를 바로 멈춘다. 펫을 눌러 대화가 열린 직후에도 라룹이 블립은 펫 소리 억제(900ms)에 막히지 않는다.
 * 라룹이 대화는 로비 누르기를 막지 않으므로(라룹이를 다시 누르면 다음 대사, 다른 곳을 누르면 닫힘) 화면 읽기에서도 창 밖을 가리지 않는다.
 */
export const PetDialogue = memo(function PetDialogue({
  viewStore,
  active,
  bottomInset,
  reduceMotion,
  onButton,
  onClose
}: {
  viewStore: Store<ViewState>;
  /** 라룹이 대화 중이고 대화창을 보여도 되는지(꾸미기·로딩 중이면 false) */
  active: boolean;
  bottomInset: number;
  reduceMotion: boolean;
  onButton: (kind: PetButtonKind) => void;
  onClose: () => void;
}) {
  const view = useStore(viewStore);
  const line = active && view.petText ? view.petText : null;
  const button = view.petButton;
  const talk = useMemo(() => (line ? { line, button } : null), [line, button]);
  const { shown, progress } = useOverlayTransition(talk, reduceMotion, 220);
  // 라룹이를 다시 눌러 대사가 바뀌면 처음 페이지부터 다시 친다(대사 글이 곧 대사 하나의 key)
  const pager = useDialoguePages(shown ? `laroop:${shown.line}` : "", shown?.line ?? "", null);
  const open = talk !== null;
  // 열릴 때 라룹이 블립 플레이어를 미리 만들어 첫 글자부터 바로 울리게 한다
  useEffect(() => {
    if (open) preloadNpcVoice("laroop");
  }, [open]);
  // 다 보였거나(눌러서 넘김 포함) 닫히면 켜진 소리를 멈추고, 대사가 바뀌거나 화면이 사라질 때도 멈춘다
  useEffect(() => {
    if (!open || pager.reveal.done) cancelNpcVoice();
  }, [open, pager.reveal.done]);
  useEffect(() => cancelNpcVoice, [pager.pageKey]);
  const onTypedChar = useCallback((char: string, index: number, text: string) => {
    if (open) playNpcCharBlip("laroop", char, isEmphasizedChar(text, index));
  }, [open]);
  if (!shown) return null;
  const choices = petDialogueChoices(shown.button, onButton, onClose);
  return (
    <Animated.View
      testID="pet-dialogue"
      pointerEvents={open ? "box-none" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      style={[styles.root, fadeSlide(progress, 24)]}
    >
      {pager.allDone && open ? <DialogueChoiceBubble choices={choices} reduceMotion={reduceMotion} testID="pet-dialogue-choices" /> : null}
      <NpcDialogueBox npc="laroop" title={LAROOP_DIALOGUE_TITLE} modal={false}
        onPress={pager.onPress} pressLabel={pager.pressLabel}
        indicator={pager.hasNext} dockStyle={{ paddingBottom: bottomInset + space.sm, maxHeight: PET_DIALOGUE_MAX_HEIGHT }}
        scrollKey={pager.pageKey}>
        <View style={styles.speech} accessibilityLiveRegion="polite">
          <TypewriterText key={pager.pageKey} text={pager.page.en} skip={pager.reveal.skipped}
            onDone={pager.reveal.markDone} onChar={pager.reveal.done ? undefined : onTypedChar} style={styles.line} />
        </View>
      </NpcDialogueBox>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, bottom: 0 },
  speech: { gap: space.sm, paddingBottom: space.xs, minHeight: 72 },
  line: { ...type.guide, lineHeight: 26, color: colors.ink }
});
