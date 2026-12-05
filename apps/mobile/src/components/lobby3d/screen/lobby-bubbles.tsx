import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import { LobbySim, hasPlaceBubble, markInfo, type LobbySnapshot, type LobbyArea, type PlaceId } from "@/lib/lobby3d/engine";
import { npcBubbleLift, npcBubbleOffset } from "@/lib/lobby3d/npc-bubble-layout";
import { type PetButtonKind } from "@/lib/lobby3d/pet";
import { shopNpcName, shopNpcOf } from "@/lib/lobby3d/shop-chatter";
import { NPC_DIALOGUE_COLORS } from "@/lib/npc-dialogue";
import { playSfx } from "@/lib/audio/sfx";
import { cancelNpcVoice, isEmphasizedChar, npcVoiceOfArea, playNpcCharBlip } from "@/lib/audio/npc-voice";
import { TypewriterText } from "@/components/dialogue/typewriter";
import { type Store, type ViewState } from "./types";
import { useStore } from "./store";
import { ALL_PLACE_IDS, BUBBLE_WIDTH } from "./constants";
import { placesOf } from "./utils";
import { styles } from "./styles";
import { PlaceBubbleMotion } from "./place-bubble-motion";

/** 말풍선의 주 버튼(장소·인사·펫 말풍선이 함께 쓴다). 모양은 질문 화면의 주 버튼과 같고, 누르는 동안 살짝 작아지고 짙어진다. */
export function BubbleButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.bubbleButton, pressed && styles.bubbleButtonPressed]}
      onPress={onPress}
    >
      <Text style={styles.bubbleButtonText}>{label}</Text>
    </Pressable>
  );
}

/** NPC 말풍선 영어 줄이 한 글자씩 나타나는 간격(ms). 글자마다 그 NPC의 '다다다다' 블립이 따라온다(블립 최소 간격 50ms라 두 글자에 한 번꼴). */
export const NPC_BUBBLE_CHAR_MS = 32;

export interface LobbyBubblesProps {
  viewStore: Store<ViewState>;
  /** 말풍선 자리가 멈출 때마다 늘어나는 수. 바뀌면 말풍선 묶음을 다시 그려 버튼을 누르는 자리를 실제 자리와 맞춘다. */
  settleStore: Store<number>;
  area: LobbyArea;
  hidden: boolean;
  /** 라룹이를 직접 눌러 건 대화(2인 확대 구도) 중이면 라룹이 말풍선만 남기고 장소 안내·플레이어·NPC 말풍선을 숨긴다. */
  petTalking?: boolean;
  reduceMotion: boolean;
  sim: LobbySim;
  bubbleLeft: Animated.Value;
  bubbleTop: Animated.Value;
  bubbleOpacity: Animated.Value;
  placeOpacity: Record<PlaceId, Animated.Value>;
  renderedLine: MutableRefObject<string>;
  applyOverlay: (snap: LobbySnapshot) => void;
  idleButton: { label: string; onPress: () => void } | null;
  onPlaceButton: (id: PlaceId) => void;
  /** 가구점 아서 이름표 화면 자리(아서 말풍선을 그 위에 띄운다). */
  npcAnchor: { left: Animated.Value; top: Animated.Value };
  /** 지금 구역에 NPC 말풍선을 붙일 이름표 자리가 있는지(없으면 NPC 말풍선을 그리지 않는다). */
  npcAnchorReady: boolean;
  /** 화면 위 안전 영역 높이(올린 NPC 말풍선이 이 밑으로 나가지 않게 한다). */
  topInset: number;
  /** 라룹이 펫 머리 위 화면 자리와 보임(펫이 숨으면 0). */
  petAnchor: { left: Animated.Value; top: Animated.Value; shown: Animated.Value };
  /** 펫 말풍선 버튼을 눌렀을 때. */
  onPetButton: (kind: PetButtonKind) => void;
  /** 라룹이 대화(petTalking) 중 말풍선의 닫기 칩을 눌렀을 때. */
  onPetClose?: () => void;
}

/**
 * 장소 안내 말풍선(장소마다 미리 만들어 두고 지금 장소의 것만 네이티브 쪽 투명도로 보인다)과 인사·짧은 말 말풍선.
 * 말풍선 상태(viewStore)를 구독해 이 부분만 다시 그린다. 자리·투명도는 로비 화면이 프레임마다 네이티브 값으로 옮긴다.
 */
export const LobbyBubbles = memo(function LobbyBubbles({
  viewStore,
  settleStore,
  area,
  hidden,
  petTalking = false,
  reduceMotion,
  sim,
  bubbleLeft,
  bubbleTop,
  bubbleOpacity,
  placeOpacity,
  renderedLine,
  applyOverlay,
  idleButton,
  onPlaceButton,
  npcAnchor,
  npcAnchorReady,
  topInset,
  petAnchor,
  onPetButton,
  onPetClose
}: LobbyBubblesProps) {
  const view = useStore(viewStore);
  useStore(settleStore);
  // 말풍선 높이(재어 본 값). 꼬리 끝이 머리 위 점에 오도록 이만큼 올린다.
  const [bubbleHeight, setBubbleHeight] = useState(60);
  const [npcHeight, setNpcHeight] = useState(48);
  const [petHeight, setPetHeight] = useState(80);
  // 재지 않은 장소(처음 보이는 옷장)는 80으로 본다
  const [placeHeights, setPlaceHeights] = useState<Partial<Record<PlaceId, number>>>(
    () => Object.fromEntries(ALL_PLACE_IDS.map((id) => [id, 80])) as Record<PlaceId, number>
  );
  // 장소 안내가 아닌 말(인사·짧은 말). 장소 안내는 아래에서 장소마다 미리 만든 말풍선이 보인다.
  const lineText = view.place === null ? view.bubbleText : "";
  // 라룹이 대화 중에는 라룹이 말풍선 말고는 숨긴다
  const othersHidden = hidden || petTalking;
  const line = useOverlayTransition(lineText || null, reduceMotion || othersHidden);
  const npc = useOverlayTransition(view.npcText || null, reduceMotion);
  // NPC 말풍선은 영어만 보이고, 번역 버튼을 누르면 그 말만 한국어로 바뀐다(새 말이 뜨거나 말풍선이 사라지면 영어로 돌아간다)
  const [koShownFor, setKoShownFor] = useState<string | null>(null);
  // 영어 줄을 다 쳐서 보인 말풍선 글(번역을 눌렀다 돌아와도 다시 치지 않는다)
  const [typedFor, setTypedFor] = useState<string | null>(null);
  useEffect(() => {
    if (!view.npcText) {
      setKoShownFor(null);
      setTypedFor(null);
    }
  }, [view.npcText]);
  // 상점 NPC·이웃의 말풍선 영어 줄은 한 글자씩 나타나고, 글자마다 그 NPC의 '다다다다' 블립이 난다(? ! 앞은 강조 블립, 공백·문장부호는 소리 없음).
  // 누구의 말풍선인지 모르면(NPC가 없는 구역) 작은 '뽁' 소리를 말풍선이 뜰 때 한 번 낸다(기존 동작).
  // 라룹이 펫 말풍선은 이 소리를 내지 않는다(펫 소리는 펫을 눌렀을 때 playSfx("petTap")이 맡는다).
  const areaRef = useRef(area);
  areaRef.current = area;
  useEffect(() => {
    if (!view.npcText || othersHidden) return;
    if (!npcVoiceOfArea(areaRef.current)) playSfx("npcBubble");
  }, [view.npcText, othersHidden]);
  // 말풍선이 사라지거나 다른 말로 바뀌거나 숨으면(화면을 떠남 포함) 켜진 블립을 멈춘다
  useEffect(() => cancelNpcVoice, [view.npcText, othersHidden]);
  const onNpcChar = (char: string, index: number, text: string) => {
    const speaker = npcVoiceOfArea(areaRef.current);
    if (speaker) playNpcCharBlip(speaker, char, isEmphasizedChar(text, index));
  };
  const pet = useOverlayTransition(view.petText || null, reduceMotion);
  const showIdleButton = Boolean(idleButton) && view.idleBubble;
  // 계산대·점원 앞에서 장소 말풍선("계산하기" 등)이 함께 보이면 NPC 말풍선을 그 높이 + 여백만큼 올려 겹치지 않게 한다.
  // 올린 자리는 화면 위 안전 영역 밑으로 막는다(npcBubbleTop과 같은 계산을 네이티브 값 위에서 한다).
  const placeShownHeight = view.place !== null && hasPlaceBubble(view.place) ? placeHeights[view.place] ?? 80 : null;
  const npcOffset = npcBubbleOffset(npcHeight, npcBubbleLift(placeShownHeight !== null, placeShownHeight ?? 0));
  const npcTopClamped = useMemo(
    () =>
      npcAnchor.top.interpolate({
        inputRange: [topInset - npcOffset, topInset - npcOffset + 1],
        outputRange: [topInset, topInset + 1],
        extrapolateLeft: "clamp"
      }),
    [npcAnchor.top, npcOffset, topInset]
  );
  // 그린 뒤 그린 글을 적어 두고 보임을 다시 맞춘다(프레임을 기다리지 않게)
  useLayoutEffect(() => {
    renderedLine.current = lineText;
    applyOverlay(sim.snapshot(Date.now()));
  });
  // 말하는 가게 NPC가 없는 구역(마을 등)이나 이름표 화면 자리가 없으면 NPC 말풍선은 그리지 않는다(실내에서 나온 뒤 좌상단에 남지 않게)
  const npcId = npcAnchorReady ? shopNpcOf(area) : null;
  const [npcEn, ...npcKoLines] = (npc.shown ?? "").split("\n");
  const npcKo = npcKoLines.join("\n");
  const showNpcKo = Boolean(npcKo) && koShownFor === npc.shown;
  const npcLine = showNpcKo ? npcKo : npcEn;
  return (
    <>
      {/* 대사도 버튼도 없는 장소는 말풍선이 없다. 대사가 없는 장소(옷장)는 버튼만 있는 말풍선이다 */}
      {othersHidden ? null : placesOf(area).filter((id) => hasPlaceBubble(id)).map((id) => {
        const active = view.place === id;
        return (
          <Animated.View
            key={`place-${id}`}
            // 닫힘 전환 중인 말풍선도 누르기와 화면 읽기에서 바로 뺀다
            pointerEvents={active ? "box-none" : "none"}
            accessibilityElementsHidden={!active}
            importantForAccessibility={active ? "auto" : "no-hide-descendants"}
            onLayout={(e) => {
              const h = Math.round(e.nativeEvent.layout.height);
              if (h > 0 && h !== (placeHeights[id] ?? 80)) setPlaceHeights((prev) => ({ ...prev, [id]: h }));
            }}
            style={[
              styles.bubbleWrap,
              {
                opacity: placeOpacity[id],
                transform: [{ translateX: bubbleLeft }, { translateY: bubbleTop }, { translateY: -(placeHeights[id] ?? 80) - 12 }]
              }
            ]}
          >
            <PlaceBubbleMotion active={active} reduceMotion={reduceMotion}>
              <View style={styles.bubble} pointerEvents="box-none">
                {markInfo(id).prompt ? (
                  <View pointerEvents="none">
                    <Text style={styles.bubbleText}>{markInfo(id).prompt}</Text>
                  </View>
                ) : null}
                {markInfo(id).buttonLabel ? (
                <BubbleButton
                  onPress={() => onPlaceButton(id)}
                  label={markInfo(id).buttonLabel} />
                ) : null}
              </View>
              <View style={styles.bubbleTail} pointerEvents="none" />
            </PlaceBubbleMotion>
          </Animated.View>
        );
      })}

      {line.shown && !othersHidden ? (
        <Animated.View
          pointerEvents={lineText ? "box-none" : "none"}
          accessibilityElementsHidden={!lineText}
          importantForAccessibility={lineText ? "auto" : "no-hide-descendants"}
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== bubbleHeight) setBubbleHeight(h);
          }}
          style={[
            styles.bubbleWrap,
            {
              opacity: bubbleOpacity,
              transform: [{ translateX: bubbleLeft }, { translateY: bubbleTop }, { translateY: -bubbleHeight - 12 }]
            }
          ]}
        >
          <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, fadeSlide(line.progress)]}>
            {/* 글 부분은 누르기를 받지 않고(뒤의 방이 받는다) 버튼만 누를 수 있다 */}
            <View style={styles.bubble} pointerEvents="box-none">
              <View pointerEvents="none">
                <Text style={styles.bubbleText}>{line.shown}</Text>
              </View>
              {showIdleButton && idleButton ? (
                <BubbleButton
                  onPress={() => {
                    // 누른 순간 인사 말풍선을 보이는 중일 때만 누른다(걷기 시작해 숨었는데 아직 다시 그리기 전이면 누르지 않은 것으로 본다)
                    if (sim.snapshot(Date.now()).idleBubble) idleButton.onPress();
                  }}
                  label={idleButton.label} />
              ) : null}
            </View>
            <View style={styles.bubbleTail} pointerEvents="none" />
          </Animated.View>
        </Animated.View>
      ) : null}

      {/* 가구점 아서의 인사 말풍선: 아서 이름표 바로 위(이름표 상자 위 끝에서 꼬리가 닿는다) */}
      {npc.shown && npcId && !othersHidden ? (
        <Animated.View
          pointerEvents={view.npcText ? "box-none" : "none"}
          accessibilityElementsHidden={!view.npcText}
          importantForAccessibility={view.npcText ? "auto" : "no-hide-descendants"}
          accessibilityLiveRegion="polite"
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== npcHeight) setNpcHeight(h);
          }}
          style={[
            styles.bubbleWrap,
            {
              transform: [{ translateX: npcAnchor.left }, { translateY: npcTopClamped }, { translateX: -BUBBLE_WIDTH / 2 }]
            }
          ]}
        >
          <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, styles.npcBubbleMotion, fadeSlide(npc.progress)]}>
            <View style={styles.npcBubbleHolder} pointerEvents="box-none">
              <View style={styles.bubble} pointerEvents="box-none">
                <View pointerEvents="none">
                  {showNpcKo ? (
                    <Text style={styles.bubbleText}>{npcLine}</Text>
                  ) : (
                    <TypewriterText
                      key={npc.shown}
                      testID="npc-bubble-line"
                      text={npcLine}
                      charMs={NPC_BUBBLE_CHAR_MS}
                      instant={!view.npcText || typedFor === npc.shown}
                      onChar={onNpcChar}
                      onDone={() => setTypedFor(npc.shown)}
                      style={styles.bubbleText}
                    />
                  )}
                </View>
                {npcKo ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={showNpcKo ? "영어 원문 보기" : "한국어 번역 보기"}
                    testID="npc-bubble-translate"
                    hitSlop={12}
                    onPress={() => setKoShownFor(showNpcKo ? null : npc.shown)}
                    style={({ pressed }) => [styles.npcTranslate, pressed && styles.npcTranslatePressed]}
                  >
                    <Text style={styles.npcTranslateText}>{showNpcKo ? "A" : "가"}</Text>
                  </Pressable>
                ) : null}
              </View>
              {/* 이름 칩: 대화창 이름표와 같은 모양으로 말풍선 위 테두리에 걸친다 */}
              <View testID="npc-bubble-name-chip" pointerEvents="none" style={[styles.npcChip, { backgroundColor: NPC_DIALOGUE_COLORS[npcId] }]}>
                <Text numberOfLines={1} style={styles.npcChipText}>{shopNpcName(npcId)}</Text>
              </View>
            </View>
            <View style={styles.bubbleTail} pointerEvents="none" />
          </Animated.View>
        </Animated.View>
      ) : null}

      {/* 라룹이 펫 말풍선: 펫 머리 위. 모양은 라룹이 말풍선(loop-card의 MascotBubble)과 같은 흰 바탕·진갈색 테두리다 */}
      {pet.shown && !hidden ? (
        <Animated.View
          testID="lobby-pet-bubble"
          pointerEvents={view.petText ? "box-none" : "none"}
          accessibilityElementsHidden={!view.petText}
          importantForAccessibility={view.petText ? "auto" : "no-hide-descendants"}
          accessibilityLiveRegion="polite"
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0 && h !== petHeight) setPetHeight(h);
          }}
          style={[
            styles.bubbleWrap,
            {
              opacity: petAnchor.shown,
              transform: [
                { translateX: petAnchor.left },
                { translateY: petAnchor.top },
                { translateX: -BUBBLE_WIDTH / 2 },
                { translateY: -petHeight - 12 }
              ]
            }
          ]}
        >
          <Animated.View pointerEvents="box-none" style={[styles.bubbleMotion, fadeSlide(pet.progress)]}>
            <View style={[styles.bubble, styles.petBubble]} pointerEvents="box-none">
              <View pointerEvents="none">
                <Text style={styles.npcName}>라룹이</Text>
                <Text style={styles.bubbleText}>{pet.shown}</Text>
              </View>
              {view.petButton ? (
                <BubbleButton
                  onPress={() => onPetButton(view.petButton!.kind)}
                  label={view.petButton.label} />
              ) : null}
              {petTalking && onPetClose ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="라룹이와 대화 닫기"
                  hitSlop={10}
                  onPress={onPetClose}
                  style={({ pressed }) => [styles.petClose, pressed && styles.npcTranslatePressed]}
                >
                  <Text style={styles.petCloseText}>✕</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={[styles.bubbleTail, styles.petBubbleTail]} pointerEvents="none" />
          </Animated.View>
        </Animated.View>
      ) : null}
    </>
  );
});
