import { memo, useLayoutEffect, useState, type MutableRefObject } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { fadeSlide, useOverlayTransition } from "@/components/lobby-hud/use-overlay-transition";
import { LobbySim, hasPlaceBubble, markInfo, type LobbySnapshot, type LobbyArea, type PlaceId } from "@/lib/lobby3d/engine";
import { type PetButtonKind } from "@/lib/lobby3d/pet";
import { type Store, type ViewState } from "./types";
import { useStore } from "./store";
import { ALL_PLACE_IDS, BUBBLE_WIDTH } from "./constants";
import { placesOf } from "./utils";
import { styles } from "./styles";
import { PlaceBubbleMotion } from "./place-bubble-motion";
import { useHudWalking } from "./activity-hud";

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

export interface LobbyBubblesProps {
  viewStore: Store<ViewState>;
  /** 말풍선 자리가 멈출 때마다 늘어나는 수. 바뀌면 말풍선 묶음을 다시 그려 버튼을 누르는 자리를 실제 자리와 맞춘다. */
  settleStore: Store<number>;
  area: LobbyArea;
  hidden: boolean;
  /**
   * 라룹이를 직접 눌러 건 대화(2인 확대 구도) 중이면 머리 위 말풍선을 모두 숨긴다(라룹이 대사는 아래 대화창 PetDialogue가 보인다).
   * 장소 안내·플레이어·NPC 말풍선도 숨긴다.
   */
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
  /** 라룹이 펫 머리 위 화면 자리와 보임(펫이 숨으면 0). */
  petAnchor: { left: Animated.Value; top: Animated.Value; shown: Animated.Value };
  /** 펫 말풍선 버튼을 눌렀을 때. */
  onPetButton: (kind: PetButtonKind) => void;
}

/**
 * 장소 안내 말풍선(장소마다 미리 만들어 두고 지금 장소의 것만 네이티브 쪽 투명도로 보인다)과 인사·짧은 말 말풍선.
 * 말풍선 상태(viewStore)를 구독해 이 부분만 다시 그린다. 자리·투명도는 로비 화면이 프레임마다 네이티브 값으로 옮긴다.
 */
export const LobbyBubbles = memo(function LobbyBubbles({
  viewStore,
  settleStore,
  area,
  hidden: hiddenByScene,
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
  petAnchor,
  onPetButton
}: LobbyBubblesProps) {
  const walking = useHudWalking();
  const hidden = hiddenByScene || (area === "village" && walking);
  const view = useStore(viewStore);
  useStore(settleStore);
  // 말풍선 높이(재어 본 값). 꼬리 끝이 머리 위 점에 오도록 이만큼 올린다.
  const [bubbleHeight, setBubbleHeight] = useState(60);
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
  // 라룹이 대화 중의 대사는 아래 대화창이 맡으므로 머리 위 말풍선은 평소 한마디(자동 안내·잠깐 누른 말)만 보인다
  const pet = useOverlayTransition(petTalking ? null : view.petText || null, reduceMotion || petTalking);
  const showIdleButton = Boolean(idleButton) && view.idleBubble;
  // 그린 뒤 그린 글을 적어 두고 보임을 다시 맞춘다(프레임을 기다리지 않게)
  useLayoutEffect(() => {
    renderedLine.current = lineText;
    applyOverlay(sim.snapshot(Date.now()));
  });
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

      {/* 라룹이 펫 말풍선: 펫 머리 위(라룹이 대화 중이 아닐 때만). 모양은 라룹이 말풍선(loop-card의 MascotBubble)과 같은 흰 바탕·진갈색 테두리다 */}
      {pet.shown && !hidden && !petTalking ? (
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
            </View>
            <View style={[styles.bubbleTail, styles.petBubbleTail]} pointerEvents="none" />
          </Animated.View>
        </Animated.View>
      ) : null}
    </>
  );
});
