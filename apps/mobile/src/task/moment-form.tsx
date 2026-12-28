import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { type LocalDate, type LocalTime, type Moment, dateTime, momentLocal, splitDateTime, toMoment } from "@planner/core";
import { currentClock } from "@planner/app";
import { Button } from "@/ui/button";
import { DateField } from "@/ui/date-field";
import { TimeField } from "@/ui/time-field";

/** When something was done: a day and a time, starting from `start`. */
export function MomentForm({ start, submit, onSubmit, onCancel }: { start: Moment; submit: string; onSubmit: (at: Moment) => void; onCancel: () => void }) {
  const from = splitDateTime(momentLocal(start));
  const [date, setDate] = useState<LocalDate | "">(from.date);
  const [time, setTime] = useState<LocalTime | "">(from.time);
  return (
    <View style={styles.form}>
      <View style={styles.row}>
        <View style={styles.day}>
          <DateField label="Done on" required value={date} onChange={setDate} />
        </View>
        <View style={styles.time}>
          <TimeField label="Done at" required value={time} onChange={setTime} />
        </View>
      </View>
      <View style={styles.row}>
        <Button grow label="Cancel" variant="ghost" onPress={onCancel} />
        <Button
          grow
          label={submit}
          variant="primary"
          disabled={!date || !time}
          onPress={() => onSubmit(toMoment(dateTime(date, time), currentClock().offset))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  row: { flexDirection: "row", gap: 8 },
  day: { flex: 3 },
  time: { flex: 2 },
});
