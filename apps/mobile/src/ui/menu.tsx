import type { ComponentType, ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, text, TOUCH } from "@/theme";
import type { IconProps } from "./icons";
import { Picker, useSheetClose } from "./sheet";

export interface MenuItem {
  label: string;
  /** What it does, or why it can't be done now. */
  note?: string;
  icon?: ComponentType<IconProps>;
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** A list of things to do, from the bottom. Draw it while it's open. The action runs once the list has left. `note` goes above them (`<PlanLockNote />`). */
export function Menu({ label, items, note, onClosed }: { label: string; items: MenuItem[]; note?: ReactNode; onClosed: () => void }) {
  return (
    <Picker label={label} onClosed={onClosed}>
      {note}
      <Items items={items} />
    </Picker>
  );
}

function Items({ items }: { items: MenuItem[] }) {
  const close = useSheetClose();
  return (
    <View style={styles.list}>
      {items.map(({ label, note, icon: Icon, danger, disabled, onPress }) => {
        const ink = disabled ? color.disabled : danger ? color.danger : color.fg;
        return (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!disabled }}
            disabled={disabled}
            onPress={() => close(onPress)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.fill }]}
          >
            {Icon && (
              <View style={styles.icon}>
                <Icon color={ink} size={16} />
              </View>
            )}
            <View style={styles.words}>
              <Text style={[text.ui, { color: ink }]}>{label}</Text>
              {!!note && <Text style={[text.meta, { color: color.label }]}>{note}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The rows' text lines up with the heading.
  list: { marginHorizontal: -12 },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.btn },
  icon: { width: 18, alignItems: "center" },
  words: { flex: 1, gap: 4 },
});
