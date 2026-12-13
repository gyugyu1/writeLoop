import { ActivityIndicator, Animated, Text, View } from "react-native";
import { useReduceMotion } from "@/components/loop-card/card-motion";
import {
  LONG_WAIT_STAGES,
  PROGRESS_STEPS,
  ProgressSteps,
  progressStepFor,
  useLoadingStage,
  useStageFade
} from "@/components/loop-card/loading-progress";
import MascotBubble from "@/components/loop-card/mascot-bubble";
import type { FeedbackLoadingStage } from "@/components/feedback-loading-overlay";
import { colors } from "@/theme/loop-card";
import { styles } from "./stamp-card-styles";

export { LONG_WAIT_STAGES, PROGRESS_STEPS, progressStepFor };

// ---------- 라룹이 말풍선 ----------

export function LoadingBubble({ stages }: { stages: FeedbackLoadingStage[] }) {
  const { stage, step } = useLoadingStage(stages, true);
  const reduceMotion = useReduceMotion();
  const title = stage?.title ?? "피드백을 만들고 있어요";
  const message = stage?.message ?? "";
  const fade = useStageFade(`${title}|${message}`, reduceMotion);
  return (
    <MascotBubble testID="mission-bubble" waiting>
      <View
        style={styles.loadingRow}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={message ? `${title}. ${message}` : title}
        accessibilityLiveRegion="polite"
      >
        <ActivityIndicator color={colors.inkSoft} importantForAccessibility="no" accessibilityElementsHidden />
        <Animated.View
          style={[
            styles.loadingText,
            {
              opacity: fade,
              transform:
                reduceMotion === false
                  ? [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }]
                  : []
            }
          ]}
        >
          <Text style={styles.loadingTitle}>{title}</Text>
          {message ? <Text style={styles.loadingMessage}>{message}</Text> : null}
        </Animated.View>
      </View>
      <ProgressSteps step={step} reduceMotion={reduceMotion} />
    </MascotBubble>
  );
}
