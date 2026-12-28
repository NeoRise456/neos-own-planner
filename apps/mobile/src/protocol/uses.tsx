import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LocalDate, Routine, RoutineEntry } from "@planner/core";
import { periodLabel, routinesUsing, type Tone, toneHex } from "@planner/app";
import { nav } from "@/lib/nav";
import { color, font, radius, text, TOUCH } from "@/theme";
import { SectionHeader } from "@/ui/bits";
import { ChevronRightIcon } from "@/ui/icons";

/** How many routines each list names before "+N more". */
const SHOWN = 3;

/**
 * Where it's used: one row per routine, which opens it. History (`past`) gives the dates instead of the
 * entries: a routine restarted every term keeps its name, and only the dates tell them apart.
 */
export function Uses({ label, uses, routines, today, past, dim }: { label: string; uses: RoutineEntry[]; routines: Map<string, Routine>; today: LocalDate; past?: boolean; dim?: boolean }) {
  const users = useMemo(() => routinesUsing(uses, routines, past ? "latest" : "next"), [uses, routines, past]);
  const [all, setAll] = useState(false);
  const folds = users.length > SHOWN + 1;
  const shown = folds && !all ? users.slice(0, SHOWN) : users;
  if (users.length === 0) return null;
  return (
    <View style={styles.section}>
      <SectionHeader label={label} />
      {shown.map(({ routine: r, entries }) => {
        const note = past ? periodLabel(r, today) : entries.join(", ");
        return (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={`${r.title}, ${note}`}
            accessibilityHint="Opens the routine"
            onPress={() => nav.routine(r.id)}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.raised }]}
          >
            <View style={[styles.dot, { backgroundColor: dim ? color.lineDash : toneHex((r.color ?? "stone") as Tone) }]} />
            <View style={styles.words}>
              <Text style={styles.title} numberOfLines={2}>
                {r.title}
              </Text>
              <Text style={[text.meta, { color: color.label }]} numberOfLines={2}>
                {note}
              </Text>
            </View>
            <ChevronRightIcon size={11} color={color.label} />
          </Pressable>
        );
      })}
      {folds && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)} style={styles.more}>
          <Text style={[text.meta, { color: color.label }]}>{all ? "Show less" : `+${users.length - shown.length} more`}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 2 },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: -10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.btn },
  dot: { width: 8, height: 8, borderRadius: 2 },
  words: { flex: 1, gap: 3 },
  title: { fontFamily: font.readStrong, fontSize: 15, lineHeight: 20, color: color.fg, includeFontPadding: false },
  more: { minHeight: TOUCH, justifyContent: "center", alignSelf: "flex-start", paddingRight: 16 },
});
