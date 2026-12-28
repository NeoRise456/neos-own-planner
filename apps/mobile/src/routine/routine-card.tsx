/** A routine in the list, as its state asks: running, being set up, or over. */
import { StyleSheet, Text, View } from "react-native";
import { type Consistency, type LocalDate, type Routine, routineStatus } from "@planner/core";
import { entriesLabel, percentLabel, percentOf, periodLabel, routineTone, timeLeftLabel } from "@planner/app";
import { nav } from "@/lib/nav";
import { color, font, text } from "@/theme";
import { Progress, ToneMark } from "@/ui/bits";
import { ListCard } from "@/ui/list-page";

function Title({ routine, filled }: { routine: Routine; filled: boolean }) {
  return (
    <View style={styles.head}>
      <View style={styles.mark}>
        <ToneMark tone={routineTone(routine)} filled={filled} />
      </View>
      <View style={styles.words}>
        <Text style={styles.title} numberOfLines={2}>
          {routine.title}
        </Text>
        {!!routine.purpose && (
          <Text style={styles.purpose} numberOfLines={1}>
            {routine.purpose}
          </Text>
        )}
      </View>
    </View>
  );
}

function Foot({ left, right }: { left: string; right: string }) {
  return (
    <View style={styles.foot}>
      <Text style={[text.meta, styles.grey, styles.shrink]}>{left}</Text>
      <Text style={[text.meta, styles.grey]}>{right}</Text>
    </View>
  );
}

/** Running or about to start: how it's going and how long is left. */
export function ActiveCard({ routine, today, score, entries }: { routine: Routine; today: LocalDate; score?: Consistency; entries: number }) {
  const left = timeLeftLabel(routine, today);
  const period = periodLabel(routine, today);
  const pct = percentOf(score);
  const said = [routine.title, pct === null ? "Nothing to count yet" : `Consistency ${pct}%`, left, period, entriesLabel(entries)].join(". ");
  return (
    <ListCard label={said} onPress={() => nav.routine(routine.id)}>
      <Title routine={routine} filled={routineStatus(routine, today) === "active"} />
      <View style={styles.score}>
        <View style={styles.numbers}>
          <Text style={styles.percent}>{percentLabel(score)}</Text>
          <Text style={[text.meta, { color: color.fg }]}>{left}</Text>
        </View>
        <View style={styles.progress}>
          <Progress value={pct ?? 0} label={`Consistency of ${routine.title}`} />
        </View>
        <Foot left={period} right={entriesLabel(entries)} />
      </View>
    </ListCard>
  );
}

export function DraftCard({ routine, today, entries }: { routine: Routine; today: LocalDate; entries: number }) {
  const period = periodLabel(routine, today);
  const ready = entries ? `${entriesLabel(entries)} ready` : entriesLabel(0);
  return (
    <ListCard label={[routine.title, "Draft", period, ready].join(". ")} onPress={() => nav.routine(routine.id)}>
      <Title routine={routine} filled={false} />
      <Foot left={period} right={ready} />
    </ListCard>
  );
}

/** Over: its name, when it was, and what it came to. */
export function EndedCard({ routine, today, score }: { routine: Routine; today: LocalDate; score?: Consistency }) {
  const period = periodLabel(routine, today);
  const pct = percentOf(score);
  return (
    <ListCard quiet label={[routine.title, "Ended", pct !== null && `Consistency ${pct}%`, period].filter(Boolean).join(". ")} onPress={() => nav.routine(routine.id)}>
      <View style={styles.over}>
        <Text style={styles.overTitle} numberOfLines={2}>
          {routine.title}
        </Text>
        <Text style={text.ui}>{percentLabel(score)}</Text>
      </View>
      <Text style={[text.meta, styles.grey]}>{period}</Text>
    </ListCard>
  );
}

const read = { color: color.white, includeFontPadding: false } as const;
const styles = StyleSheet.create({
  head: { flexDirection: "row", gap: 12 },
  mark: { paddingTop: 5 },
  words: { flex: 1, gap: 2 },
  title: { ...read, fontFamily: font.readHeavy, fontSize: 18, lineHeight: 24 },
  purpose: { ...read, fontFamily: font.read, fontSize: 14, lineHeight: 20, color: color.secondary },
  score: { gap: 10 },
  numbers: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 12 },
  percent: { ...read, fontFamily: font.readHeavy, fontSize: 28, lineHeight: 30 },
  progress: { flexDirection: "row" },
  foot: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  shrink: { flexShrink: 1 },
  grey: { color: color.label },
  over: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  overTitle: { ...read, flex: 1, fontFamily: font.readStrong, fontSize: 15, lineHeight: 20, color: color.fg },
});
