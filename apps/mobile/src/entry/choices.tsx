/** Choosing from a few that are always in sight (the desktop's `components/ui/choice.tsx`). */
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, text, TOUCH } from "@/theme";

/** One of a few short words, side by side. `label` is read aloud. */
export function Segments<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { v: V; label: string }[]; onChange: (value: V) => void }) {
  return (
    <View style={styles.side} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => (
        <Piece key={o.v} role="radio" on={o.v === value} word={o.label} name={o.label} onPress={() => onChange(o.v)} />
      ))}
    </View>
  );
}

/** Any of a few, side by side: the days of a week. `name` is read aloud. */
export function Toggles({ label, options, onToggle }: { label: string; options: { key: number; label: string; name: string; on: boolean }[]; onToggle: (key: number) => void }) {
  return (
    <View style={styles.side} accessibilityLabel={label}>
      {options.map((o) => (
        <Piece key={o.key} role="checkbox" on={o.on} word={o.label} name={o.name} onPress={() => onToggle(o.key)} />
      ))}
    </View>
  );
}

/** Its word stays on one line whatever the size of the letters: it shrinks to fit. */
function Piece({ role, on, word, name, onPress }: { role: "radio" | "checkbox"; on: boolean; word: string; name: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={{ checked: on }}
      accessibilityLabel={name}
      onPress={onPress}
      style={({ pressed }) => [styles.piece, on ? styles.on : pressed && { backgroundColor: color.fillPressed }]}
    >
      <Text style={[text.meta, { color: on ? color.bg : color.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {word}
      </Text>
    </Pressable>
  );
}

/** One of two or three, each with an example under it. */
export function ChoiceRows<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: { v: V; label: string; example: string }[];
  onChange: (value: V) => void;
}) {
  return (
    <View style={styles.rows} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.v === value;
        return (
          <Pressable
            key={o.v}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            accessibilityHint={o.example}
            onPress={() => onChange(o.v)}
            style={({ pressed }) => [styles.row, on && { borderColor: color.white }, pressed && { backgroundColor: color.lineFaint }]}
          >
            <View style={[styles.ring, on && { borderColor: color.white }]}>{on && <View style={styles.dot} />}</View>
            <View style={styles.words}>
              <Text style={[text.ui, on && { color: color.white }]}>{o.label}</Text>
              <Text style={[text.meta, { color: color.label }]}>{o.example}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Seven share the narrowest phone's row.
  side: { flexDirection: "row", gap: 4 },
  piece: { flex: 1, minHeight: TOUCH, alignItems: "center", justifyContent: "center", paddingHorizontal: 2, borderRadius: radius.btn, backgroundColor: color.fill },
  on: { backgroundColor: color.white },
  rows: { gap: 8 },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: color.line, borderRadius: radius.card },
  ring: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: color.muted, alignItems: "center", justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.white },
  words: { flex: 1, gap: 4 },
});
