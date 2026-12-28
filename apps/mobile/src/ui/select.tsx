import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, text, TOUCH } from "@/theme";
import { type FieldProps, PickField } from "./field";
import { CheckIcon, ChevronDownIcon } from "./icons";
import { Picker, useSheetClose } from "./sheet";

export interface SelectOption<V> {
  value: V;
  label: string;
}

/** One of a few options, from a list that opens at the bottom. `onClosed`: it left the screen, with or without a choice. */
export function Select<V extends string | number>({
  value,
  options,
  onPick,
  onOpen,
  onClosed,
  ...field
}: FieldProps & { value: V; options: SelectOption<V>[]; onPick: (value: V) => void; onOpen?: () => void; onClosed?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickField
        {...field}
        value={options.find((o) => o.value === value)?.label ?? ""}
        after={ChevronDownIcon}
        onPress={() => {
          onOpen?.();
          setOpen(true);
        }}
      />
      {open && (
        <Picker
          label={field.label}
          onClosed={() => {
            setOpen(false);
            onClosed?.();
          }}
        >
          <Options value={value} options={options} onPick={onPick} />
        </Picker>
      )}
    </>
  );
}

function Options<V extends string | number>({ value, options, onPick }: { value: V; options: SelectOption<V>[]; onPick: (value: V) => void }) {
  const close = useSheetClose();
  return (
    <View style={styles.list}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => {
              onPick(o.value);
              close();
            }}
            style={({ pressed }) => [styles.row, selected && { backgroundColor: color.fill }, pressed && { backgroundColor: color.fillPressed }]}
          >
            <Text style={[text.ui, styles.name, selected && { color: color.white }]}>{o.label}</Text>
            {selected && <CheckIcon color={color.white} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // The rows' text lines up with the heading.
  list: { marginHorizontal: -12 },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: radius.btn },
  name: { flex: 1 },
});
