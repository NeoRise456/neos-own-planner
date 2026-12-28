import { Pressable, StyleSheet, View } from "react-native";
import { type Tone, toneHex, type VisualState } from "@planner/app";
import { color, TOUCH } from "@/theme";
import { CheckIcon } from "./icons";

/**
 * DESIGN.md "Check (task)": todo = grey ring · done = filled with the tone · missed = grey on grey ·
 * cancelled = dashed. The circle is 22 inside a full touch target.
 */
export function Check({ state, tone, label, onPress }: { state: VisualState; tone: Tone; label: string; onPress: () => void }) {
  const hex = toneHex(tone);
  const look =
    state === "done"
      ? { backgroundColor: hex, borderColor: hex }
      : state === "missed"
        ? { backgroundColor: color.fill, borderColor: color.lineDash }
        : state === "cancelled"
          ? { borderColor: color.lineDash, borderStyle: "dashed" as const }
          : { borderColor: color.placeholder };
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: state === "done" }} accessibilityLabel={label} onPress={onPress} style={styles.target}>
      <View style={[styles.circle, look]}>{state === "done" && <CheckIcon color={color.bg} />}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
