/**
 * The panel that slides up from the bottom. It's the whole content of a route declared as a
 * sheet in `app/_layout.tsx`, so the screen behind stays visible and a form can open on top.
 *
 * Closes with a tap outside, a drag down, or Android's Back. From inside,
 * `useSheetClose()` closes it with its animation (and then runs something, if given).
 *
 * `<Picker>` is the same panel without a route, for what a field opens (a date, a time, a list).
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef } from "react";
import { BackHandler, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useIsFocused } from "expo-router";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { goBack } from "@/lib/nav";
import { color, radius } from "@/theme";
import { Label } from "./bits";
import { OnTop, Overlay } from "./overlay";
import { FormScroll, type Pull } from "./scroll";

type Close = (then?: () => void) => void;

const SheetContext = createContext<Close>(goBack);
export const useSheetClose = () => useContext(SheetContext);

const SNAP = Easing.bezier(0.2, 0.8, 0.2, 1);

export function Sheet({ label, children }: { /** Read aloud when it opens. */ label: string; children: ReactNode }) {
  // Android's Back is its own only while it's the screen on top.
  return (
    <Panel label={label} active={useIsFocused()} onClosed={goBack}>
      {children}
    </Panel>
  );
}

/** Opened by a field: draw it while it's open, and stop in `onClosed`. Its label is its heading. */
export function Picker({ label, onClosed, children }: { label: string; onClosed: () => void; children: ReactNode }) {
  useEffect(() => Keyboard.dismiss(), []);
  const onTop = useContext(OnTop);
  return (
    <Overlay>
      <Panel label={label} active={onTop} onClosed={onClosed}>
        <View style={styles.heading}>
          <Label>{label}</Label>
        </View>
        {children}
      </Panel>
    </Overlay>
  );
}

function Panel({ label, active, onClosed, children }: { label: string; active: boolean; /** After it slid out. */ onClosed: () => void; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  /** How far down it is: 0 = open. */
  const y = useSharedValue(height);
  const closing = useRef(false);

  useEffect(() => {
    y.value = withTiming(0, { duration: 240, easing: SNAP });
  }, [y]);

  const close = useCallback<Close>(
    (then) => {
      if (closing.current) return;
      closing.current = true;
      // A box still being written when it goes would pass its focus to one of the screen behind.
      Keyboard.dismiss();
      const leave = () => {
        onClosed();
        then?.();
      };
      y.value = withTiming(height, { duration: 180, easing: Easing.in(Easing.quad) }, () => scheduleOnRN(leave));
    },
    [height, y, onClosed],
  );

  // The last one to listen is asked first, so a picker over a sheet closes before it.
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      latestClose.current();
      return true;
    });
    return () => sub.remove();
  }, [active]);

  // Dragged by its top edge, or by its content when that's at its top.
  const pull: Pull = {
    move: (dy) => {
      "worklet";
      y.value = Math.max(0, dy);
    },
    end: (dy, speed) => {
      "worklet";
      if (dy > 120 || (dy > 0 && speed > 900)) scheduleOnRN(close);
      else y.value = withTiming(0, { duration: 160, easing: SNAP });
    },
  };
  const drag = usePanGesture({
    maxPointers: 1,
    onUpdate: (e) => pull.move(e.translationY),
    onDeactivate: (e) => (e.canceled ? pull.end(0, 0) : pull.end(e.translationY, e.velocityY)),
  });

  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, y.value / height) }));

  return (
    <SheetContext value={close}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.shade, shade]}>
        <Pressable style={styles.fill} accessibilityRole="button" accessibilityLabel="Close" onPress={() => close()} />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={[styles.dock, { paddingTop: insets.top + 24 }]} pointerEvents="box-none" keyboardVerticalOffset={-insets.bottom}>
        <Animated.View style={[styles.panel, panel]} accessibilityViewIsModal accessibilityLabel={label}>
          <GestureDetector gesture={drag}>
            <View style={styles.grip}>
              <View style={styles.handle} />
            </View>
          </GestureDetector>
          <FormScroll pull={pull} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 20 }}>
            {children}
          </FormScroll>
        </Animated.View>
      </KeyboardAvoidingView>
    </SheetContext>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shade: { backgroundColor: "rgba(0,0,0,0.7)" },
  dock: { flex: 1, justifyContent: "flex-end" },
  // As tall as its content, and never past the top: with the keyboard open its content scrolls.
  panel: {
    flexShrink: 1,
    backgroundColor: color.panel,
    borderTopLeftRadius: radius.tile,
    borderTopRightRadius: radius.tile,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: color.line,
  },
  grip: { height: 32, alignItems: "center", justifyContent: "center" },
  heading: { paddingBottom: 12 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: color.lineDash },
});
