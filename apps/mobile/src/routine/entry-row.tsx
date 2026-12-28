import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Clock, Routine, Task } from "@planner/core";
import { entryLabel, recentStates, routineTone, toneHex, useProtocolMap } from "@planner/app";
import type { StoredEntry } from "@planner/data";
import { color, font, text, TOUCH } from "@/theme";

/**
 * One entry: its title, its rule on one line and, once published, its last tasks as squares
 * (tone = done, grey = missed) and done / counted. `onOpen` missing = it's only read.
 */
export function EntryRow({
  entry,
  routine,
  saved,
  clock,
  score,
  published,
  over,
  onOpen,
  locked,
}: {
  entry: StoredEntry;
  routine: Routine;
  saved: Task[];
  clock: Clock;
  score?: { done: number; missed: number };
  published: boolean;
  /** The routine ended: its lights are off. */
  over: boolean;
  onOpen?: () => void;
  locked: boolean;
}) {
  const now = entry.versions[entry.versions.length - 1]!;
  const label = entryLabel(now, useProtocolMap());
  const recent = useMemo(() => (published ? recentStates({ routine, entry, saved, clock }) : []), [published, routine, entry, saved, clock]);
  const counted = score ? score.done + score.missed : 0;
  const lit = over ? color.placeholder : toneHex(routineTone(routine));
  const said = `${now.title}, ${label}${published && counted ? `, ${score!.done} of ${counted} done` : ""}`;

  const content = (
    <>
      <View style={styles.line}>
        <Text style={styles.title}>{now.title}</Text>
        {published && <Text style={[text.ui, { color: color.white }]}>{counted ? `${score!.done}/${counted}` : "—"}</Text>}
      </View>
      <Text style={[text.meta, styles.rule]}>{label}</Text>
      {recent.length > 0 && (
        <View style={styles.squares}>
          {recent.map((s, i) => (
            <View key={i} style={[styles.square, { backgroundColor: s === "done" ? lit : color.line }]} />
          ))}
        </View>
      )}
    </>
  );
  if (!onOpen)
    return (
      <View accessible accessibilityLabel={said} style={styles.row}>
        {content}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={said}
      accessibilityHint="Edit entry"
      accessibilityState={{ disabled: locked }}
      disabled={locked}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.fill }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // What lights up when it's touched reaches the edges of the screen.
  row: { minHeight: TOUCH, gap: 4, marginHorizontal: -20, paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: color.lineFaint },
  line: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  title: { flex: 1, fontFamily: font.readStrong, fontSize: 16, lineHeight: 22, color: color.white, includeFontPadding: false },
  rule: { color: color.label, lineHeight: 18 },
  squares: { flexDirection: "row", flexWrap: "wrap", gap: 3, marginTop: 6 },
  square: { width: 9, height: 9, borderRadius: 2 },
});
