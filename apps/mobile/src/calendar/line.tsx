/** One line for a task, a deadline or a routine: the all-day part, the agenda and the month's day. */
import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { type Clock, formatDuration, isRoutineCopy, type LocalDate, type Task } from "@planner/core";
import { type MonthItem, type Palette, toneHex, toneOf, type VisualState, visualState } from "@planner/app";
import { nav } from "@/lib/nav";
import { color, radius, text, TOUCH } from "@/theme";
import { CheckIcon, FlagIcon } from "@/ui/icons";

/** A routine task nobody touched is found by the day it starts, also when it's seen on a later one. */
export const openTask = (task: Task, day: LocalDate) => nav.task(task.id, isRoutineCopy(task) ? (task.startDate ?? day) : day);

interface RowProps {
  mark: ReactNode;
  title: string;
  /** In its own column, so the titles line up. Undefined: no column. */
  time?: string;
  /** On the right: "2/4", "1h". */
  note?: string;
  quiet?: boolean;
  struck?: boolean;
  label: string;
  hint?: string;
  onPress: () => void;
}

function Row({ mark, title, time, note, quiet, struck, label, hint, onPress }: RowProps) {
  const { fontScale } = useWindowDimensions();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.well }]}
    >
      {time !== undefined && <Text numberOfLines={1} style={[text.meta, { width: 42 * fontScale }, quiet && { color: color.label }]}>{time}</Text>}
      <View style={styles.mark}>{mark}</View>
      <Text numberOfLines={2} style={[text.body, styles.title, quiet && { color: color.label }, struck && styles.struck]}>
        {title}
      </Text>
      {!!note && <Text style={[text.meta, { color: color.label }]}>{note}</Text>}
    </Pressable>
  );
}

const WORDS: Record<VisualState, string> = { todo: "", done: "done", missed: "missed", cancelled: "cancelled" };

/** `time` is the shared lines' ("15:00", "2/4"). `timed`: the hours go in a column of their own. */
export const TaskLine = memo(function TaskLine({
  task,
  time,
  deadline,
  day,
  clock,
  palette,
  timed,
}: {
  task: Task;
  time?: string;
  deadline?: boolean;
  day: LocalDate;
  clock: Clock;
  palette: Palette;
  timed?: boolean;
}) {
  const state = visualState(task, clock);
  const hex = toneHex(toneOf(task, palette));
  const hour = time?.includes(":") ? time : undefined;
  const count = hour ? undefined : time;
  const length = timed && !deadline && !count && task.duration !== undefined ? formatDuration(task.duration) : undefined;
  return (
    <Row
      mark={
        state === "done" ? (
          <CheckIcon color={deadline ? color.label : hex} />
        ) : deadline ? (
          <FlagIcon color={state === "cancelled" ? color.label : color.white} />
        ) : (
          <View style={[styles.square, { backgroundColor: state === "todo" ? hex : color.lineDash }]} />
        )
      }
      title={task.title}
      time={timed ? (hour ?? "") : undefined}
      note={count ?? (timed ? length : hour)}
      quiet={state !== "todo"}
      struck={state === "cancelled"}
      label={[deadline && "Deadline", task.title, count ? `${count.replace("/", " of ")} done` : hour, length, WORDS[state]].filter(Boolean).join(", ")}
      onPress={() => openTask(task, day)}
    />
  );
});

/** "Morning routine 2/5": opens its day. */
export const RoutineLine = memo(function RoutineLine({ item, onPress }: { item: Extract<MonthItem, { kind: "routine" }>; onPress: () => void }) {
  const all = item.of > 0 && item.done === item.of;
  const hex = toneHex(item.tone);
  return (
    <Row
      mark={all ? <CheckIcon color={hex} /> : <View style={[styles.square, { backgroundColor: hex }]} />}
      title={item.title}
      time=""
      note={`${item.done}/${item.of}`}
      quiet={all}
      label={`${item.title}, ${item.done} of ${item.of} done`}
      hint="Opens the day"
      onPress={onPress}
    />
  );
});

const styles = StyleSheet.create({
  // Its pressed look reaches a little past the text.
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: -8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.btn },
  mark: { width: 12, alignItems: "center" },
  square: { width: 8, height: 8, borderRadius: 2 },
  title: { flex: 1, color: color.white },
  struck: { textDecorationLine: "line-through" },
});
