import { router } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Panel from "@/components/loop-card/panel";
import PillButton from "@/components/loop-card/pill-button";
import RoundIconButton, { BACK_ICON } from "@/components/loop-card/round-icon-button";
import MobileScreenHeader from "@/components/mobile-screen-header";
import SignInGate from "@/components/sign-in-gate";
import type { NowInEnglishScheduleMode } from "@/lib/notification-time";
import { stepQuestionTime, useNotificationSettings, type LearningKind } from "@/lib/use-notification-settings";
import { colors, lineWidth, minTouch, radius, space, type } from "@/theme/loop-card";

const LEARNING_ROWS: { kind: LearningKind; title: string; body: string }[] = [
  { kind: "reflection", title: "다음 날 회고", body: "어제 '지금 생각나는 대로' 회고가 아침 9시에 도착하면 알려드려요." },
  { kind: "question", title: "오늘의 질문", body: "정한 시각까지 답하지 않았으면 알려드려요." },
  { kind: "draft", title: "쓰다 만 글 이어 쓰기", body: "질문 답변을 저장하고 3시간 뒤에 알려드려요." },
  { kind: "streak", title: "연속 기록 지키기", body: "오늘 마치지 않았으면 저녁 8시에 알려드려요." },
  { kind: "returning", title: "오랜만에 다시 오기", body: "들어오지 않으면 2일, 5일 뒤에 알려드려요." }
];

const SCHEDULE_MODES: { mode: NowInEnglishScheduleMode; label: string }[] = [
  { mode: "HOURLY_ANCHOR", label: "정각 기준" },
  { mode: "FROM_NOW", label: "지금부터" }
];

const pad = (value: number) => value.toString().padStart(2, "0");
const formatMinute = (minute: number) => `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;

export default function NotificationSettingsScreen() {
  return (
    <SignInGate returnPath="/notification-settings">
      <NotificationSettingsContent />
    </SignInGate>
  );
}

function NotificationSettingsContent() {
  const { settings, error, refresh, retry, update, requestPermission, isEnabled, questionTimeInQuietHours } =
    useNotificationSettings();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  // 앞의 변경이 끝나기 전의 탭은 받지 않는다. 스테퍼가 지난 값에서 다시 계산하지 않게 한다.
  async function run(operation: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      await operation();
    } catch (cause) {
      Alert.alert("알림 설정을 바꾸지 못했어요", cause instanceof Error ? cause.message : "잠시 후 다시 시도해 주세요.");
      void refresh();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function toggleMaster() {
    void run(async () => {
      if (isEnabled) {
        await update({ master: false });
        return;
      }
      const result = await requestPermission();
      if (result.blocked) {
        Alert.alert("알림이 막혀 있어요", "휴대폰 설정에서 알림을 허용해 주세요.", [
          { text: "닫기", style: "cancel" },
          { text: "설정 열기", onPress: () => void Linking.openSettings().catch(() => {}) }
        ]);
      } else if (!result.granted) {
        Alert.alert("알림을 허용하지 않았어요", "알림을 받으려면 전체 알림을 다시 켜 주세요.");
      }
    });
  }

  const locked = !isEnabled;
  const quiet = settings?.quietHours;

  function questionTimeNotice() {
    if (!settings || !quiet || !questionTimeInQuietHours) return null;
    // 자정을 넘는 방해금지의 밤 쪽에 걸리면 같은 날로 미룰 수 없어 예약하지 않는다(notification-plan).
    const skipped = quiet.startHour > quiet.endHour && settings.questionTime >= quiet.startHour * 60;
    return skipped
      ? "방해금지 시간과 겹쳐서 알림이 오지 않아요. 시각을 바꿔 주세요."
      : `방해금지 시간과 겹쳐서 ${pad(quiet.endHour)}:00에 알려드려요.`;
  }
  const notice = questionTimeNotice();

  function shiftQuietHour(key: "startHour" | "endHour", direction: -1 | 1) {
    if (!quiet) return;
    const otherHour = key === "startHour" ? quiet.endHour : quiet.startHour;
    let next = (quiet[key] + direction + 24) % 24;
    if (next === otherHour) next = (next + direction + 24) % 24;
    void run(() => update({ quietHours: { ...quiet, [key]: next } }));
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <MobileScreenHeader
          title="알림 설정"
          leftAccessory={
            <RoundIconButton
              icon={BACK_ICON}
              accessibilityLabel="뒤로 가기"
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/me"))}
            />
          }
        />

        {!settings || !quiet ? (
          error ? (
            <Panel tone="flat">
              <Text style={styles.body}>알림 설정을 불러오지 못했어요.</Text>
              <PillButton label="다시 시도" loading={busy} onPress={() => void run(retry)} />
            </Panel>
          ) : (
            <ActivityIndicator color={colors.accent} accessibilityLabel="불러오는 중" />
          )
        ) : (
          <>
            <Panel tone="flat">
              <Row
                title="전체 알림"
                body="모든 알림을 한 번에 켜고 꺼요."
                status={isEnabled ? "켜짐" : "꺼짐"}
                checked={isEnabled}
                busy={busy}
                onToggle={toggleMaster}
              />
            </Panel>

            <Panel tone="flat" testID="learning-notifications" style={locked && styles.dimmed}>
              <Text style={styles.sectionTitle} accessibilityRole="header">학습 알림</Text>
              {LEARNING_ROWS.map(({ kind, title, body }, index) => (
                <View key={kind} style={[styles.item, index > 0 && styles.divider]}>
                  <Row
                    title={title}
                    body={body}
                    checked={settings.toggles[kind]}
                    disabled={locked}
                    busy={busy}
                    onToggle={() => void run(() => update({ toggles: { [kind]: !settings.toggles[kind] } }))}
                  />
                  {kind === "question" ? (
                    <>
                      <Stepper
                        label="알림 시각"
                        value={formatMinute(settings.questionTime)}
                        decreaseLabel="오늘의 질문 알림 30분 앞당기기"
                        increaseLabel="오늘의 질문 알림 30분 늦추기"
                        disabled={locked}
                        busy={busy}
                        onDecrease={() => void run(() => update({ questionTime: stepQuestionTime(settings.questionTime, -30) }))}
                        onIncrease={() => void run(() => update({ questionTime: stepQuestionTime(settings.questionTime, 30) }))}
                      />
                      {notice && settings.toggles.question ? <Text style={styles.notice}>{notice}</Text> : null}
                    </>
                  ) : null}
                </View>
              ))}
            </Panel>

            <Panel tone="flat" testID="periodic-notification" style={locked && styles.dimmed}>
              <Row
                title="지금 생각나는 대로"
                body="정한 간격마다 지금 하는 일을 영어로 남기라고 알려드려요."
                checked={settings.now.enabled}
                disabled={locked}
                busy={busy}
                onToggle={() => void run(() => update({ now: { enabled: !settings.now.enabled } }))}
              />
              <Stepper
                label="반복 간격"
                value={`${settings.now.intervalHours}시간마다`}
                decreaseLabel="반복 간격 줄이기"
                increaseLabel="반복 간격 늘리기"
                disabled={locked}
                busy={busy}
                atMin={settings.now.intervalHours <= 1}
                atMax={settings.now.intervalHours >= 12}
                onDecrease={() => void run(() => update({ now: { intervalHours: settings.now.intervalHours - 1 } }))}
                onIncrease={() => void run(() => update({ now: { intervalHours: settings.now.intervalHours + 1 } }))}
              />
              <Text style={styles.label}>예약 기준</Text>
              <View style={styles.segments}>
                {SCHEDULE_MODES.map(({ mode, label }) => {
                  const selected = settings.now.scheduleMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      accessibilityRole="button"
                      accessibilityState={{ selected, disabled: locked }}
                      disabled={locked || busy}
                      style={[styles.segment, selected && styles.segmentSelected]}
                      onPress={() => void run(() => update({ now: { scheduleMode: mode } }))}
                    >
                      <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </Panel>

            <Panel tone="flat" testID="quiet-hours" style={locked && styles.dimmed}>
              <Row
                title="방해금지 시간"
                body="모든 알림에 공통 적용돼요 (한국 시간 기준)"
                checked={quiet.enabled}
                disabled={locked}
                busy={busy}
                onToggle={() => void run(() => update({ quietHours: { ...quiet, enabled: !quiet.enabled } }))}
              />
              {quiet.enabled ? (
                <>
                  <Stepper
                    label="시작"
                    value={`${pad(quiet.startHour)}:00`}
                    decreaseLabel="방해금지 시작 한 시간 앞당기기"
                    increaseLabel="방해금지 시작 한 시간 늦추기"
                    disabled={locked}
                    busy={busy}
                    onDecrease={() => shiftQuietHour("startHour", -1)}
                    onIncrease={() => shiftQuietHour("startHour", 1)}
                  />
                  <Stepper
                    label="종료"
                    value={`${pad(quiet.endHour)}:00`}
                    decreaseLabel="방해금지 종료 한 시간 앞당기기"
                    increaseLabel="방해금지 종료 한 시간 늦추기"
                    disabled={locked}
                    busy={busy}
                    onDecrease={() => shiftQuietHour("endHour", -1)}
                    onIncrease={() => shiftQuietHour("endHour", 1)}
                  />
                </>
              ) : null}
            </Panel>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// 제목·한 줄 설명·스위치. busy는 흐리게 하지 않고 탭만 막는다(저장할 때마다 깜빡이지 않게).
function Row({ title, body, status, checked, disabled = false, busy, onToggle }: {
  title: string;
  body: string;
  status?: string;
  checked: boolean;
  disabled?: boolean;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={title}
        accessibilityState={{ checked, disabled }}
        disabled={disabled || busy}
        onPress={onToggle}
        style={styles.switchTouch}
      >
        <View style={[styles.track, checked && styles.trackOn]}>
          <View style={[styles.knob, checked && styles.knobOn]} />
        </View>
        {status ? <Text style={styles.status}>{status}</Text> : null}
      </Pressable>
    </View>
  );
}

function Stepper({ label, value, decreaseLabel, increaseLabel, disabled, busy, atMin, atMax, onDecrease, onIncrease }: {
  label: string;
  value: string;
  decreaseLabel: string;
  increaseLabel: string;
  disabled: boolean;
  busy: boolean;
  atMin?: boolean;
  atMax?: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  const button = (symbol: string, accessibilityLabel: string, atEnd: boolean | undefined, onPress: () => void): ReactNode => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || Boolean(atEnd) }}
      disabled={disabled || busy || atEnd}
      onPress={onPress}
      style={[styles.stepButton, atEnd && styles.dimmed]}
    >
      <Text style={styles.stepSymbol}>{symbol}</Text>
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.stepControl}>
        {button("−", decreaseLabel, atMin, onDecrease)}
        <Text style={styles.stepValue}>{value}</Text>
        {button("+", increaseLabel, atMax, onIncrease)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.ground },
  content: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: space.xxl, gap: space.lg },
  sectionTitle: { ...type.guide, color: colors.ink },
  item: { gap: space.sm, paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stampEmpty },
  dimmed: { opacity: 0.45 },
  row: { flexDirection: "row", alignItems: "center", gap: space.md },
  rowCopy: { flex: 1, minWidth: 0, gap: space.xs },
  rowTitle: { ...type.title, color: colors.ink },
  body: { ...type.caption, color: colors.inkSoft },
  switchTouch: { minWidth: 56, minHeight: minTouch, alignItems: "center", justifyContent: "center", gap: space.xs },
  track: {
    width: 52,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.sunken,
    justifyContent: "center",
    paddingHorizontal: 3
  },
  trackOn: { backgroundColor: colors.line },
  knob: { width: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.line },
  knobOn: { backgroundColor: colors.panel, alignSelf: "flex-end" },
  status: { ...type.caption, color: colors.ink },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: space.sm },
  label: { ...type.label, color: colors.ink },
  stepControl: { flexDirection: "row", alignItems: "center", gap: space.sm },
  stepButton: {
    width: minTouch,
    height: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  stepSymbol: { ...type.buttonLarge, color: colors.ink },
  stepValue: { ...type.button, color: colors.ink, minWidth: 84, textAlign: "center" },
  notice: { ...type.caption, color: colors.removed },
  segments: { flexDirection: "row", gap: space.sm },
  segment: {
    flex: 1,
    minHeight: minTouch,
    borderRadius: radius.pill,
    borderWidth: lineWidth,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center"
  },
  segmentSelected: { backgroundColor: colors.line },
  segmentText: { ...type.button, color: colors.ink },
  segmentTextSelected: { color: colors.panel }
});
