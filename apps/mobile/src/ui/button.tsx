import { Pressable, type PressableProps, StyleSheet, Text } from "react-native";
import { color, radius, text, TOUCH } from "@/theme";

type Variant = "primary" | "quiet" | "ghost" | "danger";

const LOOK: Record<Variant, { rest: string; pressed: string; ink: string }> = {
  primary: { rest: color.white, pressed: color.primaryPressed, ink: color.bg },
  quiet: { rest: color.fill, pressed: color.fillPressed, ink: color.fg },
  ghost: { rest: "transparent", pressed: color.lineFaint, ink: color.ghost },
  danger: { rest: color.dangerFill, pressed: color.dangerFillPressed, ink: color.danger },
};

/** DESIGN.md "Buttons", as tall as a touch target. Disabled always looks the same. */
export function Button({ label, variant = "quiet", disabled, ...props }: Omit<PressableProps, "children" | "style"> & { label: string; variant?: Variant }) {
  const look = LOOK[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={({ pressed }) => [styles.button, { backgroundColor: disabled ? color.lineDash : pressed ? look.pressed : look.rest }]}
      {...props}
    >
      <Text style={[text.ui, { color: disabled ? color.disabled : look.ink }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: TOUCH, borderRadius: radius.card, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
});
