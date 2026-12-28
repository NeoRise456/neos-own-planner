/**
 * A month to pick a day from (the desktop's `MonthCalendar`): Monday first, the chosen day in
 * white, a grey ring on today. Six rows always, so it never changes size between months.
 */
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type LocalDate, addDays, daysInMonth, isoWeekday, makeDate, parseDate } from "@planner/core";
import { format, parseISO } from "date-fns";
import { color, radius, text } from "@/theme";
import { Button, RoundButton } from "./button";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function MonthCalendar({
  value,
  today,
  min,
  max,
  onPick,
  onClear,
}: {
  value?: LocalDate;
  today: LocalDate;
  min?: LocalDate;
  max?: LocalDate;
  onPick: (day: LocalDate) => void;
  /** Shows "Clear". */
  onClear?: () => void;
}) {
  const [first, setFirst] = useState(() => {
    const { year, month } = parseDate(value ?? today);
    return makeDate(year, month, 1);
  });
  const { year, month } = parseDate(first);
  const lead = isoWeekday(first) - 1;
  const days = daysInMonth(year, month);
  const out = (d: LocalDate) => (min !== undefined && d < min) || (max !== undefined && d > max);

  const previous = () => {
    const last = parseDate(addDays(first, -1));
    setFirst(makeDate(last.year, last.month, 1));
  };
  const next = () => setFirst(addDays(first, days));

  return (
    <View style={styles.calendar}>
      <View style={styles.head}>
        <Text style={[text.body, { color: color.white }]} accessibilityLiveRegion="polite">
          {format(parseISO(first), "MMMM yyyy")}
        </Text>
        <View style={styles.arrows}>
          <RoundButton label="Previous month" icon={ChevronLeftIcon} onPress={previous} />
          <RoundButton label="Next month" icon={ChevronRightIcon} onPress={next} />
        </View>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((w) => (
          <Text key={w} style={[text.label, styles.weekday]}>
            {w}
          </Text>
        ))}
      </View>
      {Array.from({ length: 6 }, (_, w) => (
        <View key={w} style={styles.week}>
          {Array.from({ length: 7 }, (_, c) => {
            const n = w * 7 + c - lead + 1;
            if (n < 1 || n > days) return <View key={c} style={styles.cell} />;
            const d = makeDate(year, month, n);
            const selected = d === value;
            const disabled = out(d);
            return (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={format(parseISO(d), "EEEE d MMMM yyyy") + (d === today ? ", today" : "")}
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => onPick(d)}
                style={({ pressed }) => [
                  styles.cell,
                  styles.day,
                  d === today && { borderColor: color.label },
                  pressed && { backgroundColor: color.fill },
                  selected && { backgroundColor: color.white, borderColor: color.white },
                ]}
              >
                <Text style={[text.ui, { color: selected ? color.bg : disabled ? color.lineDash : color.fg }]}>{n}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
      <View style={styles.foot}>
        {onClear ? <Button label="Clear" variant="ghost" onPress={onClear} /> : <View />}
        <Button label="Today" disabled={out(today)} onPress={() => onPick(today)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: 2 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 8 },
  arrows: { flexDirection: "row", gap: 12 },
  week: { flexDirection: "row", gap: 2 },
  weekday: { flex: 1, textAlign: "center", paddingVertical: 8 },
  cell: { flex: 1, height: 44 },
  day: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "transparent", borderRadius: radius.btn },
  foot: { flexDirection: "row", justifyContent: "space-between", marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: color.lineSoft },
});
