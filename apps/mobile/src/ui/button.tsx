import type { ComponentType } from "react";
import { Pressable, type PressableProps, StyleSheet, Text } from "react-native";
import { color, radius, text, TOUCH } from "@/theme";
import type { IconProps } from "./icons";

type Variant = "primary" | "quiet" | "ghost" | "danger";

const LOOK: Record<Variant, { rest: string; pressed: string; ink: string }> = {
  primary: { rest: color.white, pressed: color.primaryPressed, ink: color.bg },
  quiet: { rest: color.fill, pressed: color.fillPressed, ink: color.fg },
  ghost: { rest: "transparent", pressed: color.lineFaint, ink: color.ghost },
  danger: { rest: color.dangerFill, pressed: color.dangerFillPressed, ink: color.danger },
};

type Base = Omit<PressableProps, "children" | "style"> & { label: string };

/** DESIGN.md "Buttons", as tall as a touch target. Disabled always looks the same. One primary per area. */
export function Button({
  label,
  variant = "quiet",
  icon: Icon,
  grow,
  disabled,
  ...props
}: Base & { variant?: Variant; icon?: ComponentType<IconProps>; /** Fills the row. */ grow?: boolean }) {
  const look = LOOK[variant];
  const ink = disabled ? color.disabled : look.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={({ pressed }) => [styles.button, grow && styles.grow, { backgroundColor: disabled ? color.lineDash : pressed ? look.pressed : look.rest }]}
      {...props}
    >
      {Icon && <Icon color={ink} />}
      <Text style={[text.ui, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A round button with only an icon (‹ ›, close, settings): 36 drawn, 48 to touch. `label` is read aloud. */
export function RoundButton({ label, icon: Icon, plain, disabled, ...props }: Base & { icon: ComponentType<IconProps>; /** No ring. */ plain?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [styles.round, plain && styles.plain, pressed && { backgroundColor: color.fill }]}
      {...props}
    >
      <Icon color={disabled ? color.lineDash : color.fg} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    borderRadius: radius.card,
    paddingHorizontal: 16,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  /** Three share a row: less padding, so "Cancel" fits with large text. */
  grow: { flex: 1, paddingHorizontal: 8 },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: color.line, alignItems: "center", justifyContent: "center" },
  plain: { borderColor: "transparent" },
});
