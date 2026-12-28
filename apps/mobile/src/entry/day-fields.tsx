/** What each of its days gets: one or several times, or a number of them. */
import { StyleSheet, Text, View } from "react-native";
import {
  addSlot,
  changeSlot,
  digits,
  type EntryDraft,
  type EntryDraftErrors,
  removeSlot,
  type SlotDraft,
  slotsHelp,
  withDeadlines,
  withSlotStart,
} from "@planner/app";
import { color, radius, text } from "@/theme";
import { Label } from "@/ui/bits";
import { Button, RoundButton } from "@/ui/button";
import { Input } from "@/ui/field";
import { CloseIcon, PlusIcon } from "@/ui/icons";
import { TimeField } from "@/ui/time-field";
import { ChoiceRows } from "./choices";

interface Props {
  draft: EntryDraft;
  errors: EntryDraftErrors;
  /** Which time `errors.times` is about. */
  wrongSlot?: number;
  onChange: (change: (d: EntryDraft) => EntryDraft) => void;
}

const LENGTH = { autoCapitalize: "none", autoCorrect: false, returnKeyType: "done" } as const;

export function DayFields(props: Props) {
  const { draft, onChange } = props;
  return (
    <>
      <ChoiceRows
        label="Each day gets"
        value={draft.perDay}
        options={[
          { v: "times", label: "Fixed times", example: "18:00, or 08:00 / 14:00 / 20:00, or just “sometime that day”" },
          { v: "count", label: "A count", example: "Water 4 times a day" },
        ]}
        onChange={(perDay) => onChange((d) => ({ ...d, perDay }))}
      />
      {draft.perDay === "times" ? <Times {...props} /> : <Count {...props} />}
    </>
  );
}

function Times({ draft, errors, wrongSlot = 0, onChange }: Props) {
  const { slots, deadlineOpen } = draft;
  const several = slots.length > 1;
  return (
    <>
      {slots.map((slot, i) => (
        <Slot
          key={i}
          slot={slot}
          number={several ? i + 1 : undefined}
          deadline={deadlineOpen}
          error={wrongSlot === i ? errors.times : undefined}
          onChange={(change) => onChange((d) => changeSlot(d, i, change))}
          onRemove={() => onChange((d) => removeSlot(d, i))}
        />
      ))}
      <View style={styles.more}>
        <Button variant="ghost" icon={PlusIcon} label="Add a time" onPress={() => onChange(addSlot)} />
        {deadlineOpen ? (
          <Button variant="ghost" icon={CloseIcon} label={several ? "Remove deadlines" : "Remove deadline"} onPress={() => onChange((d) => withDeadlines(d, false))} />
        ) : (
          <Button variant="ghost" icon={PlusIcon} label="Add a deadline" onPress={() => onChange((d) => withDeadlines(d, true))} />
        )}
      </View>
      <Text style={[text.meta, styles.help]}>{slotsHelp(deadlineOpen)}</Text>
    </>
  );
}

/** One time: its start, its end (without a start, its length) and its deadline. `number`: which one, when there are several. */
function Slot({
  slot,
  number,
  deadline,
  error,
  onChange,
  onRemove,
}: {
  slot: SlotDraft;
  number?: number;
  deadline: boolean;
  error?: string;
  onChange: (change: (s: SlotDraft) => SlotDraft) => void;
  onRemove: () => void;
}) {
  return (
    <View style={[styles.slot, number !== undefined && styles.card]}>
      {number !== undefined && (
        <View style={styles.head}>
          <Label bright>{`Time ${number}`}</Label>
          <RoundButton plain label={`Remove time ${number}`} icon={CloseIcon} onPress={onRemove} />
        </View>
      )}
      <View style={styles.pair}>
        <View style={styles.half}>
          <TimeField label="Start" placeholder="Any time" value={slot.startTime} onChange={(start) => onChange((s) => withSlotStart(s, start))} />
        </View>
        <View style={styles.half}>
          {slot.startTime ? (
            <TimeField label="End" placeholder="No end" value={slot.endTime} onChange={(endTime) => onChange((s) => ({ ...s, endTime }))} />
          ) : (
            <Input {...LENGTH} label="Length" placeholder="e.g. 20m" value={slot.length} onChangeText={(length) => onChange((s) => ({ ...s, length }))} />
          )}
        </View>
      </View>
      {deadline && <TimeField label="Deadline" placeholder="No deadline" value={slot.dueTime} onChange={(dueTime) => onChange((s) => ({ ...s, dueTime }))} />}
      {!!error && (
        <Text style={[text.meta, { color: color.error }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </View>
  );
}

function Count({ draft, errors, onChange }: Props) {
  const write = (patch: Partial<EntryDraft>) => onChange((d) => ({ ...d, ...patch }));
  return (
    <>
      <Input
        label="How many times a day"
        error={errors.count}
        value={draft.count}
        onChangeText={(t) => write({ count: digits(t) })}
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={2}
        selectTextOnFocus
      />
      <Input
        {...LENGTH}
        label="Length"
        placeholder="—"
        help="How long each one takes, e.g. 5m"
        error={errors.duration}
        value={draft.countLength}
        onChangeText={(countLength) => write({ countLength })}
      />
      <TimeField label="All by (optional)" placeholder="No deadline" value={draft.countDue} onChange={(countDue) => write({ countDue })} />
    </>
  );
}

const styles = StyleSheet.create({
  slot: { gap: 12 },
  card: { padding: 12, paddingTop: 6, borderWidth: 1, borderColor: color.line, borderRadius: radius.card },
  // The ✕ hangs into the margin.
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginRight: -6, marginBottom: -6 },
  pair: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
  // A ghost button's words line up with the fields; the gaps around it are its own.
  more: { flexDirection: "row", flexWrap: "wrap", marginLeft: -16, marginVertical: -10 },
  help: { color: color.label },
});
