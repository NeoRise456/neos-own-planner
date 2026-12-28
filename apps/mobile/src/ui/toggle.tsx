import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { color, text, TOUCH } from "@/theme";

const SNAP = Easing.bezier(0.2, 0.8, 0.2, 1);
const KNOB_OFF = "#333333"; // the desktop's `toggle.tsx`

/** A setting that's on or off: its name, what it does, and the switch. The whole row switches it. */
export function ToggleRow({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const on = useSharedValue(checked ? 1 : 0);
  useEffect(() => {
    on.value = withTiming(checked ? 1 : 0, { duration: 180, easing: SNAP });
  }, [checked, on]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [color.fill, color.white]) }));
  const knob = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.value, [0, 1], [KNOB_OFF, color.bg]),
    transform: [{ translateX: on.value * 16 }],
  }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled: !!disabled }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[styles.row, disabled && styles.disabled]}
    >
      <View style={styles.words}>
        <Text style={text.ui}>{label}</Text>
        {!!hint && <Text style={[text.meta, { color: color.label }]}>{hint}</Text>}
      </View>
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 16 },
  disabled: { opacity: 0.5 },
  words: { flex: 1, gap: 4 },
  track: { width: 42, height: 26, borderRadius: 13, padding: 4 },
  knob: { width: 18, height: 18, borderRadius: 9 },
});
