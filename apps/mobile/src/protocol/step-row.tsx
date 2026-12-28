import { useRef } from "react";
import { type HostInstance, Pressable, StyleSheet, Text, View } from "react-native";
import { stepNumber } from "@planner/app";
import { color, font, radius, text, TOUCH } from "@/theme";
import { DotsIcon } from "@/ui/icons";
import { useHoldInSight } from "@/ui/scroll";

/** A step, big enough to read with the hands busy. The whole row is the button. */
export function StepRow({
  index,
  step,
  mode,
  inSight,
  disabled,
  onPress,
}: {
  index: number;
  step: string;
  /** "moving": the one being moved. "place": another goes here if it's tapped. */
  mode?: "moving" | "place";
  /** The page scrolls to it. */
  inSight: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const row = useRef<HostInstance>(null);
  useHoldInSight(row, inSight, index);
  return (
    <View ref={row} collapsable={false} style={styles.line}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Step ${index + 1}, ${step}`}
        accessibilityHint={mode === "place" ? "Moves the step here" : mode ? undefined : "Edit, move or remove"}
        accessibilityState={{ disabled, selected: mode === "moving" }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [styles.row, mode === "moving" && styles.moving, pressed && { backgroundColor: color.raised }]}
      >
        <Text style={[text.meta, styles.number, mode === "moving" && { color: color.white }]}>{stepNumber(index)}</Text>
        <Text style={styles.step}>{step}</Text>
        {/* Its room stays while one is moved, so no step wraps differently. */}
        <View style={[styles.more, !!mode && styles.hidden]}>
          <DotsIcon size={14} color={disabled ? color.lineDash : color.placeholder} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { borderBottomWidth: 1, borderBottomColor: color.lineFaint },
  // Its words line up with the page; the pressed color and the ring go past them. The ring is always there, so nothing moves.
  row: {
    minHeight: TOUCH + 4,
    flexDirection: "row",
    gap: 8,
    marginHorizontal: -10,
    paddingHorizontal: 9,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: radius.btn,
  },
  moving: { borderColor: color.white, backgroundColor: color.raised },
  number: { minWidth: 26, color: color.label, lineHeight: 25 },
  step: { flex: 1, fontFamily: font.readRegular, fontSize: 17, lineHeight: 25, color: color.fg, includeFontPadding: false },
  more: { height: 25, justifyContent: "center", paddingLeft: 6 },
  hidden: { opacity: 0 },
});
