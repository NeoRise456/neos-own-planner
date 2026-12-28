/**
 * One looping wheel of numbers 0…count-1 (DESIGN.md "Date & time fields"). The number on the
 * middle row is the one it stands for. Drag or fling it, or tap a number to roll it to the
 * middle; it always stops on a number.
 *
 * It turns on the UI thread: `at` is how far it has turned, and the numbers are one long text
 * that slides by it, so no number is drawn again while it moves.
 */
import { type Ref, useImperativeHandle } from "react";
import { StyleSheet, Text, View } from "react-native";
import { AndroidHaptics, performAndroidHapticsAsync } from "expo-haptics";
import { GestureDetector, useCompetingGestures, usePanGesture, useTapGesture } from "react-native-gesture-handler";
import Animated, { cancelAnimation, Easing, type EasingFunction, type SharedValue, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { color, text } from "@/theme";

export const WHEEL_ROW = 40;
/** Rows on each side of the middle one. */
const AROUND = 2;
export const WHEEL_HEIGHT = (AROUND * 2 + 1) * WHEEL_ROW;

/** How long a fling keeps going: the distance is its speed times this many seconds. */
const COAST = 0.22;
const MAX_SPEED = 7000;

const pad = (n: number) => String(n).padStart(2, "0");

export interface WheelHandle {
  /** Rolls to a number, the short way round. It isn't reported back. */
  roll: (n: number) => void;
}

export function Wheel({ ref, count, value, label, onTurn, onMoving }: { ref: Ref<WheelHandle>; count: number; /** Where it starts; later on, only what's read aloud. */ value: number; label: string; /** Each number that passes the middle. */ onTurn: (n: number) => void; /** It was set turning by hand, or stopped on a number (already reported). */ onMoving: (moving: boolean) => void }) {
  const at = useSharedValue(value * WHEEL_ROW);
  /** Turned by hand: only then its numbers are reported. */
  const byHand = useSharedValue(false);
  /** Rolling by itself after the hand left it. */
  const gliding = useSharedValue(false);
  /** It was turning when it was touched: that touch only stops it. */
  const caught = useSharedValue(false);

  function turned(n: number) {
    void performAndroidHapticsAsync(AndroidHaptics.Clock_Tick);
    onTurn(n);
  }

  function stopped(n: number) {
    onTurn(n);
    onMoving(false);
  }

  function stop() {
    "worklet";
    gliding.value = false;
    const row = Math.round(at.value / WHEEL_ROW);
    at.value = row * WHEEL_ROW;
    scheduleOnRN(stopped, ((row % count) + count) % count);
  }

  /** To a number, and says when it gets there; one touched or rolled away on its way never does. */
  function glide(to: number, config: { duration: number; easing: EasingFunction }) {
    "worklet";
    const mine = byHand.value;
    gliding.value = mine;
    if (mine) scheduleOnRN(onMoving, true);
    at.value = withTiming(to, config, (finished) => {
      if (finished && mine) stop();
    });
  }

  /** Rolls `rows` from the number nearest the middle. */
  function rollBy(rows: number) {
    "worklet";
    glide((Math.round(at.value / WHEEL_ROW) + rows) * WHEEL_ROW, { duration: 220, easing: Easing.out(Easing.cubic) });
  }

  function rollTo(n: number) {
    "worklet";
    byHand.value = false;
    const now = Math.round(at.value / WHEEL_ROW);
    const ahead = (((n - now) % count) + count) % count;
    rollBy(ahead > count / 2 ? ahead - count : ahead);
  }

  useImperativeHandle(ref, () => ({ roll: (n) => scheduleOnUI(rollTo, n) }));

  useAnimatedReaction(
    () => ((Math.round(at.value / WHEEL_ROW) % count) + count) % count,
    (n, before) => {
      if (before !== null && n !== before && byHand.value) scheduleOnRN(turned, n);
    },
  );

  const pan = usePanGesture({
    activeOffsetY: [-4, 4],
    onBegin: () => {
      caught.value = Math.abs(at.value - Math.round(at.value / WHEEL_ROW) * WHEEL_ROW) > 1;
      cancelAnimation(at);
      byHand.value = true;
      // Touched as it arrived: it has stopped. Otherwise letting go rolls it onto a number.
      if (gliding.value && !caught.value) stop();
    },
    onActivate: () => {
      scheduleOnRN(onMoving, true);
    },
    onUpdate: (e) => {
      at.value -= e.changeY;
    },
    onFinalize: (e) => {
      // Touched without dragging: back onto a number (a tap on another row takes over).
      if (e.canceled && caught.value) rollBy(0);
    },
    onDeactivate: (e) => {
      const speed = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, -e.velocityY));
      const to = Math.round((at.value + speed * COAST) / WHEEL_ROW) * WHEEL_ROW;
      // The curve starts at the finger's speed (4 × distance / time) and ends exactly on a number.
      const time = speed === 0 ? 0 : ((to - at.value) / speed) * 4000;
      glide(to, { duration: Math.max(180, Math.min(1000, time)), easing: Easing.out(Easing.poly(4)) });
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      if (!caught.value) rollBy(Math.floor(e.y / WHEEL_ROW) - AROUND);
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.wheel}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: pad(value) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          const n = (value + (e.nativeEvent.actionName === "increment" ? 1 : -1) + count) % count;
          scheduleOnUI(rollTo, n);
          onTurn(n);
        }}
      >
        <Numbers at={at} count={count} top={0} style={styles.around} />
        <Fade edge="top" />
        <Fade edge="bottom" />
        {/* The middle row again, bigger and white, seen only through its own window. */}
        <View style={styles.middle}>
          <Numbers at={at} count={count} top={AROUND * WHEEL_ROW} style={styles.chosen} />
        </View>
      </View>
    </GestureDetector>
  );
}

/** The whole lap, with a few numbers of the next one at each end, slid so that `at` is on the middle row. `top`: where its window starts. */
function Numbers({ at, count, top, style }: { at: SharedValue<number>; count: number; top: number; style: object }) {
  const lap = count * WHEEL_ROW;
  const slide = useAnimatedStyle(() => ({ transform: [{ translateY: -WHEEL_ROW - top - (((at.value % lap) + lap) % lap) }] }));
  const numbers = Array.from({ length: count + (AROUND + 1) * 2 }, (_, i) => pad((i - AROUND - 1 + count) % count)).join("\n");
  return (
    <Animated.View style={[styles.numbers, { height: lap + (AROUND + 1) * 2 * WHEEL_ROW }, slide]}>
      <Text style={[text.ui, styles.number, style]} allowFontScaling={false}>
        {numbers}
      </Text>
    </Animated.View>
  );
}

/** The rows fade out towards the edge. */
function Fade({ edge }: { edge: "top" | "bottom" }) {
  const [from, to] = edge === "top" ? [1, 0] : [0, 1];
  return (
    <View style={[styles.fade, edge === "top" ? { top: 0 } : { bottom: 0 }]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={edge} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.panel} stopOpacity={from} />
            <Stop offset="1" stopColor={color.panel} stopOpacity={to} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${edge})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wheel: { flex: 1, height: WHEEL_HEIGHT, overflow: "hidden" },
  numbers: { position: "absolute", top: 0, left: 0, right: 0 },
  number: { lineHeight: WHEEL_ROW, textAlign: "center", fontVariant: ["tabular-nums"] },
  around: { fontSize: 16, color: color.secondary },
  chosen: { fontSize: 22, color: color.white },
  middle: { position: "absolute", top: AROUND * WHEEL_ROW, left: 0, right: 0, height: WHEEL_ROW, overflow: "hidden", backgroundColor: color.fill },
  fade: { position: "absolute", left: 0, right: 0, height: AROUND * WHEEL_ROW },
});
