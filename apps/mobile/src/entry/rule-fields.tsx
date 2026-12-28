/** How often an entry repeats: the frequency, every how many, and which days. Only what the chosen frequency needs shows. */
import { StyleSheet, Text, View } from "react-native";
import { digits, type EntryDraft, type EntryDraftErrors, FREQS, MONTHS, NTHS, toggleWeekday, WEEKDAY_SHORT } from "@planner/app";
import { color, text } from "@/theme";
import { Field, Input } from "@/ui/field";
import { Select } from "@/ui/select";
import { ChoiceRows, Segments, Toggles } from "./choices";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAY_OPTIONS = WEEKDAYS.map((label, i) => ({ value: i + 1, label }));
const MONTH_OPTIONS = MONTHS.map((label, i) => ({ value: i + 1, label }));
const NTH_OPTIONS = NTHS.map((n) => ({ value: n.v, label: n.label }));

const DIGITS = { keyboardType: "number-pad", returnKeyType: "done", selectTextOnFocus: true } as const;

export function RuleFields({ draft, errors, onChange }: { draft: EntryDraft; errors: EntryDraftErrors; onChange: (change: (d: EntryDraft) => EntryDraft) => void }) {
  const write = (patch: Partial<EntryDraft>) => onChange((d) => ({ ...d, ...patch }));
  const { unit } = FREQS.find((f) => f.v === draft.freq)!;

  return (
    <>
      <Segments label="How often" value={draft.freq} options={FREQS} onChange={(freq) => write({ freq })} />
      <Input
        {...DIGITS}
        label="Every"
        error={errors.interval}
        value={draft.interval}
        onChangeText={(t) => write({ interval: digits(t) })}
        maxLength={3}
        right={<Text style={[text.ui, styles.unit]}>{Number(draft.interval) === 1 ? unit : `${unit}s`}</Text>}
      />

      {draft.freq === "weekly" && (
        <Field label="Days" error={errors.weekdays}>
          <Toggles
            label="Days"
            options={WEEKDAY_SHORT.map((label, i) => ({ key: i + 1, label, name: WEEKDAYS[i]!, on: draft.weekdays.includes(i + 1) }))}
            onToggle={(day) => onChange((d) => toggleWeekday(d, day))}
          />
        </Field>
      )}

      {draft.freq === "monthly" && (
        <>
          <ChoiceRows
            label="Which day of the month"
            value={draft.monthBy}
            options={[
              { v: "day", label: "On a day", example: "e.g. the 14th" },
              { v: "weekday", label: "On a weekday", example: "e.g. the last Friday" },
            ]}
            onChange={(monthBy) => write({ monthBy })}
          />
          {draft.monthBy === "day" ? (
            <Input
              {...DIGITS}
              label="Day of the month"
              help="The 31st falls on the last day in shorter months"
              error={errors.day}
              value={draft.monthDay}
              onChangeText={(t) => write({ monthDay: digits(t) })}
              maxLength={2}
            />
          ) : (
            <View style={styles.pair}>
              <View style={styles.narrow}>
                <Select label="On the" value={draft.nth} options={NTH_OPTIONS} onPick={(nth) => write({ nth })} />
              </View>
              <View style={styles.wide}>
                <Select label="Weekday" value={draft.nthWeekday} options={WEEKDAY_OPTIONS} onPick={(nthWeekday) => write({ nthWeekday })} />
              </View>
            </View>
          )}
        </>
      )}

      {draft.freq === "yearly" && (
        <View style={styles.pair}>
          <View style={styles.narrow}>
            <Input {...DIGITS} label="Day" error={errors.day} value={draft.yearDay} onChangeText={(t) => write({ yearDay: digits(t) })} maxLength={2} />
          </View>
          <View style={styles.wide}>
            <Select label="Month" error={errors.month} value={draft.yearMonth} options={MONTH_OPTIONS} onPick={(yearMonth) => write({ yearMonth })} />
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  unit: { color: color.label, paddingRight: 12 },
  pair: { flexDirection: "row", gap: 12 },
  narrow: { flex: 2 },
  wide: { flex: 3 },
});
