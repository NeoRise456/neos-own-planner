import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { protocolNote, useProtocolChoices } from "@planner/app";
import { color, radius, text, TOUCH } from "@/theme";
import { type FieldProps, Input, PickField } from "@/ui/field";
import { CheckIcon, ChevronDownIcon } from "@/ui/icons";
import { Picker, useSheetClose } from "@/ui/sheet";

/** One protocol or none (""), from a list that searches titles and steps, past ones too. */
export function ProtocolField({ value, onChange, ...field }: FieldProps & { value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { selected } = useProtocolChoices(value, "");
  const help = selected?.status === "past" ? "A past protocol. Using it in a running routine makes it active again." : field.help;
  return (
    <>
      <PickField {...field} help={help} value={selected?.protocol.title ?? ""} placeholder="None" after={ChevronDownIcon} onPress={() => setOpen(true)} onClear={() => onChange("")} />
      {open && (
        <Picker label={field.label} onClosed={() => setOpen(false)}>
          <Protocols value={value} onPick={onChange} />
        </Picker>
      )}
    </>
  );
}

function Protocols({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const close = useSheetClose();
  const [query, setQuery] = useState("");
  const { rows } = useProtocolChoices(value, query);
  const pick = (id: string) => {
    onPick(id);
    close();
  };
  return (
    <View style={styles.picker}>
      <Input label="Search" placeholder="Title or step" value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" />
      <View style={styles.list}>
        {!query.trim() && <Row title="None" selected={value === ""} onPress={() => pick("")} />}
        {rows.map((row) => (
          <Row key={row.protocol.id} title={row.protocol.title} note={protocolNote(row)} selected={row.protocol.id === value} onPress={() => pick(row.protocol.id)} />
        ))}
        {rows.length === 0 && <Text style={[text.meta, styles.none]}>{query.trim() ? `No protocol matches “${query.trim()}”.` : "No protocols yet. They're made in Protocols."}</Text>}
      </View>
    </View>
  );
}

function Row({ title, note, selected, onPress }: { title: string; note?: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, selected && { backgroundColor: color.fill }, pressed && { backgroundColor: color.fillPressed }]}
    >
      <View style={styles.words}>
        <Text style={text.ui} numberOfLines={2}>
          {title}
        </Text>
        {!!note && <Text style={[text.meta, { color: color.label }]}>{note}</Text>}
      </View>
      {selected && <CheckIcon color={color.white} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 12 },
  // The rows' text lines up with the heading.
  list: { marginHorizontal: -12 },
  row: { minHeight: TOUCH, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: radius.btn },
  words: { flex: 1, gap: 4 },
  none: { color: color.label, paddingHorizontal: 12, paddingVertical: 12 },
});
