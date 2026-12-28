/** What a routine's screen says first: how it's going, or that nobody sees it yet. */
import { StyleSheet, Text, View } from "react-native";
import type { Consistency, RoutineStatus } from "@planner/core";
import { consistencyLine, entriesLabel, percentLabel, percentOf } from "@planner/app";
import { color, font, radius, text } from "@/theme";
import { Label, Progress } from "@/ui/bits";

export function ConsistencyCard({ score, status }: { score: Consistency; status: RoutineStatus }) {
  const line = consistencyLine(score, status);
  const pct = percentOf(score);
  return (
    <View style={styles.card}>
      <View style={styles.numbers} accessible accessibilityLabel={pct === null ? line : `Consistency ${pct}%. ${line}`}>
        <Text style={styles.percent}>{percentLabel(score)}</Text>
        <Text style={[text.meta, styles.grey, styles.line]}>{line}</Text>
      </View>
      <View style={styles.progress}>
        <Progress value={pct ?? 0} label="Consistency" dim={status === "ended"} />
      </View>
      <Text style={[text.meta, styles.grey, styles.help]}>Done ÷ (done + missed). Cancelled and not-yet-due tasks don't count.</Text>
    </View>
  );
}

/** Takes its place while it's a draft: what a draft is, and what's missing to publish it (`waiting`). */
export function DraftNote({ entries, waiting }: { entries: number; waiting: string | null | undefined }) {
  return (
    <View style={[styles.card, { backgroundColor: color.raised }]}>
      <Label>Draft</Label>
      <Text style={styles.what}>Nothing shows in Todo or Calendar yet.</Text>
      <Text style={styles.how}>
        Set it up freely: changes just overwrite, there's no history yet. Publishing starts its tasks from that day, or from its start date if that's later.
      </Text>
      <Text style={[text.meta, styles.grey]}>{waiting ?? `${entriesLabel(entries)} ready`}</Text>
    </View>
  );
}

const read = { color: color.white, includeFontPadding: false } as const;
const styles = StyleSheet.create({
  card: { gap: 12, paddingHorizontal: 18, paddingVertical: 18, borderWidth: 1, borderColor: color.lineSoft, borderRadius: radius.tile },
  numbers: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 14, rowGap: 4 },
  percent: { ...read, fontFamily: font.readHeavy, fontSize: 56, lineHeight: 58, letterSpacing: -1.7 },
  line: { flexShrink: 1 },
  progress: { flexDirection: "row" },
  grey: { color: color.label },
  help: { lineHeight: 18 },
  what: { ...read, fontFamily: font.readStrong, fontSize: 18, lineHeight: 24 },
  how: { ...read, fontFamily: font.readRegular, fontSize: 15, lineHeight: 21, color: color.secondary },
});
