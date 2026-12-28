/** A month: what each day has in marks, and under it every task of the chosen day. */
import { memo, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { type CalendarDay, addDays, daysInMonth, eachDay, filterByTag, type LocalDate, makeDate, mondayOf, parseDate, type Task } from "@planner/core";
import { calendarDays, type DayLine, monthDayList, monthItems, type MonthItem, type Palette, tagsOf, tasksOnDays, toneHex, toneOf, type VisualState, visualState } from "@planner/app";
import { format, parseISO } from "date-fns";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { TagFilter } from "@/task/tag-filter";
import { color, radius, text } from "@/theme";
import { EmptyState, SectionHeader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { FlagIcon } from "@/ui/icons";
import { TaskLine } from "./line";
import { useSlideIn, useSwipe } from "./use-swipe";
import { useRange } from "./use-range";
import type { ViewProps } from "./view";

const NONE: Task[] = [];
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
/** Marks in a cell before the count of the rest. */
const MARKS = 3;

/** The same day of another month, or its last one: 31 Jan → 28 Feb. */
export function monthAway(day: LocalDate, by: number): LocalDate {
  const { year, month, day: n } = parseDate(day);
  const at = year * 12 + month - 1 + by;
  const [y, m] = [Math.floor(at / 12), (at % 12) + 1];
  return makeDate(y, m, Math.min(n, daysInMonth(y, m)));
}

export function MonthView({ day, today, clock, palette, tagFilter, onTag, onDay, onOpenDay, onMonth }: ViewProps & { onMonth: (by: 1 | -1) => void }) {
  const { year, month } = parseDate(day);
  const first = makeDate(year, month, 1);
  const from = mondayOf(first);
  const to = addDays(mondayOf(makeDate(year, month, daysInMonth(year, month))), 6);
  const range = useRange(from, to);
  const read = range.has(from, to);
  const tasks = read ? range.tasks : NONE;
  const days = useMemo(() => calendarDays(filterByTag(tasks, tagFilter), from, to, today), [tasks, tagFilter, from, to, today]);
  const cells = useMemo(() => new Map(days.map((d) => [d.day, cellOf(d, palette)])), [days, palette]);
  const found = useMemo(() => tagsOf(tasksOnDays(calendarDays(tasks, from, to, today)), palette.tags, tagFilter), [tasks, from, to, today, palette.tags, tagFilter]);
  // While another month is read the last one's stay, so the grid doesn't jump up and down.
  const [tags, setTags] = useState(found);
  if (read && tags !== found) setTags(found);
  const chosen = days.find((d) => d.day === day);
  const lines = useMemo(() => (chosen ? monthDayList(chosen, palette) : []), [chosen, palette]);
  const swipe = useSwipe(onMonth);
  const entering = useSlideIn(first);

  if (range.error) return <EmptyState glyph="Db" title="The tasks couldn't be read" body={range.error.message} />;
  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.fill}>
        <FlatList<DayLine>
          data={lines}
          keyExtractor={(l) => `${l.deadline ? "d-" : ""}${l.task.id}`}
          renderItem={({ item }) => <TaskLine {...item} day={day} clock={clock} palette={palette} timed />}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <>
              {tags.length > 0 && <TagFilter tags={tags} selected={tagFilter} onSelect={onTag} />}
              <View style={styles.week}>
                {WEEKDAYS.map((w) => (
                  <Text key={w} style={[text.label, styles.weekday]} maxFontSizeMultiplier={1.3}>
                    {w}
                  </Text>
                ))}
              </View>
              <Animated.View key={first} entering={entering}>
                {Array.from({ length: days.length / 7 }, (_, w) => (
                  <View key={w} style={styles.week}>
                    {eachDay(addDays(from, w * 7), addDays(from, w * 7 + 6)).map((d) => (
                      <Cell key={d} day={d} cell={cells.get(d)!} clockAt={clock.at} chosen={d === day} isToday={d === today} outside={d.slice(0, 7) !== day.slice(0, 7)} onPick={onDay} />
                    ))}
                  </View>
                ))}
              </Animated.View>
              <View style={styles.list}>
                <SectionHeader label={format(parseISO(day), "EEEE d MMM")} bright right={<Button variant="ghost" label="Open day" onPress={() => onOpenDay(day)} />} />
              </View>
              {read && !lines.length && <Text style={[text.meta, styles.nothing]}>Nothing planned</Text>}
            </>
          }
        />
      </View>
    </GestureDetector>
  );
}

/** What a cell draws. */
interface CellData {
  deadlines: MonthItem[];
  marks: { item: MonthItem; hex: string }[];
  rest: number;
  /** Everything there, for its label. */
  count: number;
}

function cellOf(d: CalendarDay, palette: Palette): CellData {
  const items = monthItems(d, palette);
  const others = items.filter((i) => i.kind !== "deadline");
  // A cancelled one won't happen: it's in the day's list, not in its marks.
  const live = others.filter((i) => i.kind === "routine" || i.task.cancelledAt === undefined);
  const shown = live.slice(0, MARKS);
  return {
    deadlines: items.filter((i) => i.kind === "deadline" && i.task.cancelledAt === undefined),
    marks: shown.map((item) => ({ item, hex: toneHex(item.kind === "routine" ? item.tone : item.kind === "task" ? toneOf(item.task, palette) : "stone") })),
    rest: live.length - shown.length,
    count: items.length,
  };
}

/** A routine is done when all of it is; it's never drawn as missed (its line says 2/5). */
function stateOf(item: MonthItem, at: string): VisualState {
  if (item.kind === "routine") return item.of > 0 && item.done === item.of ? "done" : "todo";
  return visualState(item.task, { at, offset: 0 });
}

/** Filled = done, outline = to do, grey = missed, as `ToneMark` everywhere. The flag is a deadline still open. */
const Cell = memo(function Cell({
  day,
  cell,
  clockAt,
  chosen,
  isToday,
  outside,
  onPick,
}: {
  day: LocalDate;
  cell: CellData;
  clockAt: string;
  chosen: boolean;
  isToday: boolean;
  outside: boolean;
  onPick: (day: LocalDate) => void;
}) {
  const due = cell.deadlines.length;
  const open = cell.deadlines.some((i) => stateOf(i, clockAt) === "todo");
  const label = [
    format(parseISO(day), "EEEE d MMMM"),
    isToday && "today",
    cell.count === 0 ? "nothing" : `${cell.count} ${cell.count === 1 ? "item" : "items"}`,
    due > 0 && `${due} ${due === 1 ? "deadline" : "deadlines"}`,
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label.filter(Boolean).join(", ")}
      accessibilityState={{ selected: chosen }}
      onPress={() => onPick(day)}
      style={({ pressed }) => [styles.cell, chosen && styles.chosen, pressed && { backgroundColor: color.fill }, outside && styles.outside]}
    >
      <View style={[styles.number, isToday && { backgroundColor: color.white }]}>
        <Text style={[text.meta, { color: isToday ? color.bg : chosen ? color.white : color.secondary }]} maxFontSizeMultiplier={1.3}>
          {String(Number(day.slice(8)))}
        </Text>
      </View>
      <View style={styles.marks}>
        {due > 0 && <FlagIcon size={10} color={open ? color.white : color.disabled} />}
        {cell.marks.map(({ item, hex }) => {
          const state = stateOf(item, clockAt);
          const ink = state === "missed" ? color.lineDash : hex;
          return <View key={item.key} style={[styles.mark, { borderColor: ink, backgroundColor: state === "done" ? ink : undefined }]} />;
        })}
      </View>
      <Text style={styles.rest} maxFontSizeMultiplier={1.2}>
        {cell.rest > 0 ? `+${cell.rest}` : ""}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 96 },
  week: { flexDirection: "row", marginHorizontal: -8 },
  weekday: { flex: 1, textAlign: "center", paddingVertical: 8, letterSpacing: 0 },
  cell: {
    flex: 1,
    minHeight: 58,
    alignItems: "center",
    gap: 4,
    paddingTop: 5,
    borderWidth: 1,
    borderColor: "transparent",
    borderTopColor: color.lineFaint,
  },
  chosen: { borderColor: color.white, borderTopColor: color.white, borderRadius: radius.btn, backgroundColor: color.well },
  outside: { opacity: 0.45 },
  number: { minWidth: 24, alignItems: "center", paddingHorizontal: 4, paddingVertical: 2, borderRadius: 5 },
  marks: { height: 10, flexDirection: "row", alignItems: "center", gap: 3 },
  mark: { width: 7, height: 7, borderRadius: 2, borderWidth: 1.5 },
  rest: { ...text.label, letterSpacing: 0, lineHeight: 12 },
  list: { marginTop: 16, marginBottom: 4 },
  nothing: { color: color.label, paddingVertical: 12 },
});
