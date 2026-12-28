/** One day: its week to jump in, what has no hour, and its hours. */
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { type CalendarDay, addDays, eachDay, filterByTag, type LocalDate, mondayOf, type Task } from "@planner/core";
import { allDayLines, calendarDays, tagsOf, tasksOnDays } from "@planner/app";
import { format, parseISO } from "date-fns";
import { GestureDetector } from "react-native-gesture-handler";
import { TagFilter } from "@/task/tag-filter";
import { color, radius, text, TOUCH } from "@/theme";
import { EmptyState } from "@/ui/bits";
import { Hours } from "./hours";
import { TaskLine } from "./line";
import { useSwipe } from "./use-swipe";
import { useRange } from "./use-range";
import type { ViewProps } from "./view";

const NONE: Task[] = [];
/** Lines above the hours before "+N more". */
const ALL_DAY = 3;
/** Split screen or a floating window: the hours come first. */
const LOW = 360;

export function DayView(props: ViewProps) {
  const { day, today, palette, tagFilter, onTag, onDay } = props;
  const [room, setRoom] = useState(Infinity);
  // The weeks around are read too, so turning to the next day never waits.
  const monday = mondayOf(day);
  const [from, to] = [addDays(monday, -7), addDays(monday, 13)];
  const range = useRange(from, to);
  const tasks = range.has(day, day) ? range.tasks : NONE;
  const data = useMemo(() => calendarDays(filterByTag(tasks, tagFilter), day, day, today)[0]!, [tasks, tagFilter, day, today]);
  const tags = useMemo(() => tagsOf(tasksOnDays(calendarDays(tasks, day, day, today)), palette.tags, tagFilter), [tasks, day, today, palette.tags, tagFilter]);
  const swipe = useSwipe((by) => onDay(addDays(day, by)));

  if (range.error) return <EmptyState glyph="Db" title="The tasks couldn't be read" body={range.error.message} />;
  return (
    <View style={styles.fill} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      {room >= LOW && <WeekStrip day={day} today={today} onDay={onDay} />}
      {tags.length > 0 && room >= LOW && (
        <View style={styles.side}>
          <TagFilter tags={tags} selected={tagFilter} onSelect={onTag} />
        </View>
      )}
      <GestureDetector gesture={swipe}>
        <View style={styles.fill}>
          <AllDay key={day} data={data} room={room} {...props} />
          <Hours data={data} today={today} clock={props.clock} palette={palette} tagFilter={tagFilter} />
        </View>
      </GestureDetector>
    </View>
  );
}

/** Monday to Sunday: the chosen day in white, a grey ring on today. */
function WeekStrip({ day, today, onDay }: Pick<ViewProps, "day" | "today" | "onDay">) {
  const monday = mondayOf(day);
  return (
    <View style={styles.strip}>
      {eachDay(monday, addDays(monday, 6)).map((d) => {
        const on = d === day;
        const date = parseISO(d);
        return (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityLabel={format(date, "EEEE d MMMM") + (d === today ? ", today" : "")}
            accessibilityState={{ selected: on }}
            onPress={() => onDay(d)}
            style={({ pressed }) => [styles.key, d === today && { borderColor: color.label }, pressed && { backgroundColor: color.fill }, on && styles.chosen]}
          >
            <Text style={[text.label, styles.weekday, on && { color: color.bg }]} maxFontSizeMultiplier={1.3}>
              {format(date, "EEEEEE")}
            </Text>
            <Text style={[text.ui, { color: on ? color.bg : color.fg }]} maxFontSizeMultiplier={1.3}>
              {format(date, "d")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Deadlines, then what floats through the day. Open, it scrolls inside its part of the screen. */
function AllDay({ data, room, day, clock, palette }: { data: CalendarDay; room: number; day: LocalDate } & Pick<ViewProps, "clock" | "palette">) {
  const [open, setOpen] = useState(false);
  const lines = allDayLines(data, palette);
  if (!lines.length) return null;
  // One over is simply shown.
  const folds = lines.length > ALL_DAY + 1;
  return (
    <View style={[styles.allDay, { maxHeight: room * 0.5 }]}>
      <ScrollView style={styles.lines} contentContainerStyle={styles.side}>
        {(open || !folds ? lines : lines.slice(0, ALL_DAY)).map((l) => (
          <TaskLine key={`${l.deadline ? "d-" : ""}${l.task.id}`} {...l} day={day} clock={clock} palette={palette} />
        ))}
      </ScrollView>
      {folds && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={{ top: 4, bottom: 8 }} onPress={() => setOpen(!open)} style={styles.more}>
          <Text style={[text.meta, { color: color.label }]}>{open ? "Show less" : `+${lines.length - ALL_DAY} more`}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  side: { paddingHorizontal: 20 },
  strip: { flexDirection: "row", gap: 2, paddingHorizontal: 16, paddingBottom: 6 },
  key: { flex: 1, minHeight: TOUCH, alignItems: "center", justifyContent: "center", gap: 4, borderWidth: 1, borderColor: "transparent", borderRadius: radius.btn },
  chosen: { backgroundColor: color.white, borderColor: color.white },
  weekday: { letterSpacing: 0 },
  allDay: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: color.lineSoft },
  lines: { flexGrow: 0 },
  more: { minHeight: 36, paddingHorizontal: 20, justifyContent: "center" },
});
