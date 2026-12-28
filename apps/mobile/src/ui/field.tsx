/** What a form is made of: a label, a control and a line under it (the desktop's `components/ui/field.tsx`). */
import { type ComponentRef, type ComponentType, type ReactNode, type Ref, useRef, useState } from "react";
import { type HostInstance, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";
import { color, font, radius, text, TOUCH } from "@/theme";
import { CloseIcon, type IconProps } from "./icons";
import { useHoldInSight } from "./scroll";

/** What every field takes. An error takes the help's place. */
export interface FieldProps {
  label: string;
  help?: string;
  error?: string;
}

/** Around a control. The ones here already draw it; use it for your own. */
export function Field({ label, help, error, children }: FieldProps & { children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={text.meta} importantForAccessibility="no">
        {label}
      </Text>
      {children}
      {!!(error || help) && (
        <Text style={[text.meta, { color: error ? color.error : color.label }]} accessibilityLiveRegion={error ? "polite" : "none"}>
          {error || help}
        </Text>
      )}
    </View>
  );
}

/** A text box with its label, kept in sight while it's being written. `title`: what a thing is called, bigger. `right` goes inside the box. */
export function Input({
  label,
  help,
  error,
  title,
  right,
  ref,
  style,
  onFocus,
  onBlur,
  ...props
}: FieldProps & Omit<TextInputProps, "accessibilityLabel"> & { title?: boolean; right?: ReactNode; ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const [focused, setFocused] = useState(false);
  const box = useRef<HostInstance>(null);
  useHoldInSight(box, focused);
  return (
    <Field label={label} help={help} error={error}>
      <View ref={box} collapsable={false} style={[styles.box, focused && { borderColor: color.muted }, !!error && { borderColor: color.errorLine }]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error || help}
          placeholderTextColor={color.placeholder}
          selectionColor={color.label}
          cursorColor={color.white}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, title && styles.title, props.multiline && styles.lines, style]}
          {...props}
        />
        {right}
      </View>
    </Field>
  );
}

/** Looks like a text box; tapping it opens something to choose from. `value` is what it says ("" = nothing chosen). */
export function PickField({
  label,
  help,
  error,
  value,
  placeholder = "",
  icon: Icon,
  after: After,
  onPress,
  onClear,
}: FieldProps & {
  value: string;
  placeholder?: string;
  icon?: ComponentType<IconProps>;
  /** On the right, when there's no ✕. */
  after?: ComponentType<IconProps>;
  onPress: () => void;
  /** Shows ✕ when there's something to clear. */
  onClear?: () => void;
}) {
  const clears = !!onClear && value !== "";
  return (
    <Field label={label} help={help} error={error}>
      <View style={[styles.box, !!error && { borderColor: color.errorLine }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${value || placeholder}`}
          accessibilityHint={error || help}
          onPress={onPress}
          style={({ pressed }) => [styles.pick, clears && styles.beforeClear, pressed && { backgroundColor: color.lineFaint }]}
        >
          {Icon && <Icon color={color.label} size={16} />}
          <Text style={[text.ui, styles.value, !value && { color: color.placeholder }]} numberOfLines={1}>
            {value || placeholder}
          </Text>
          {After && !clears && <After color={color.label} />}
        </Pressable>
        {clears && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label.toLowerCase()}`} onPress={onClear} hitSlop={{ right: 8 }} style={styles.clear}>
            <CloseIcon color={color.label} size={12} />
          </Pressable>
        )}
      </View>
    </Field>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  box: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: color.line, borderRadius: radius.btn, backgroundColor: color.bg },
  input: { flex: 1, minHeight: TOUCH - 2, paddingHorizontal: 12, paddingVertical: 0, color: color.fg, fontFamily: font.ui, fontSize: 14 },
  title: { fontFamily: font.read, fontSize: 18 },
  lines: { minHeight: 96, paddingVertical: 12, textAlignVertical: "top", fontFamily: font.read, fontSize: 16, lineHeight: 22 },
  pick: { flex: 1, minHeight: TOUCH - 2, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: radius.btn },
  beforeClear: { paddingRight: 0 },
  value: { flex: 1 },
  clear: { width: 40, height: TOUCH - 2, alignItems: "center", justifyContent: "center" },
});
