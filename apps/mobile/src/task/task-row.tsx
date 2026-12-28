import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { LocalDate } from "@planner/core";
import type { TaskView } from "@planner/app";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { nav } from "@/lib/nav";
import { color, radius, text, TOUCH } from "@/theme";
import { MiniSquare } from "@/ui/bits";
import { Check } from "@/ui/check";
import { useTaskActions } from "./use-task-actions";

const CHECK_LABEL = { todo: "Mark done", missed: "Mark done", done: "Mark not done", cancelled: "Uncancel" } as const;

/** A second tap on the same check this soon is the same tap. */
const SAME_TAP_MS = 600;

/**
 * A task in a list: check · title · when. The check carries the tone. The meta sits beside the
 * title and drops under it when both don't fit. The rest of the row opens the task's panel.
 * The check changes under the finger, before the database answers.
 */
export function TaskRow({
  view,
  day,
  count,
  lit,
  onTap,
}: {
  view: TaskView;
  day: LocalDate;
  count?: { done: number; of: number };
  /** Just added: lights up once. */
  lit?: boolean;
  /** Before the check does anything; false = ignore this tap. */
  onTap?: () => boolean;
}) {
  const { task, tone, meta } = view;
  const actions = useTaskActions(task);
  const tappedAt = useRef(0);

  /** What it's about to be. Dropped as soon as the task changes, if it couldn't be saved, or after 3 s. */
  const [next, setNext] = useState<{ from: TaskView["state"]; to: TaskView["state"] } | null>(null);
  const state = next?.from === view.state ? next.to : view.state;
  useEffect(() => {
    setNext((n) => (n && n.from !== view.state ? null : n));
  }, [view.state]);
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(() => setNext(null), 3000);
    return () => clearTimeout(timer);
  }, [next]);

  function onCheck() {
    if (Date.now() - tappedAt.current < SAME_TAP_MS || state !== view.state) return;
    if (onTap && !onTap()) return;
    tappedAt.current = Date.now();
    if (state === "missed") return nav.lateTick(task.id, day);
    const done = state === "cancelled" ? actions.uncancel() : state === "done" ? actions.untick() : actions.tick();
    setNext({ from: state, to: state === "todo" ? "done" : "todo" });
    void done.then((ok) => {
      if (!ok) setNext(null);
    });
  }

  return (
    <View style={[styles.row, state === "done" && styles.doneRow]}>
      {lit && <Glow />}
      <Check state={state} tone={tone} label={`${CHECK_LABEL[state]}: ${task.title}`} onPress={onCheck} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[task.title, meta, count && `${count.done} of ${count.of}`].filter(Boolean).join(", ")}
        onPress={() => nav.task(task.id, day)}
        style={({ pressed }) => [styles.body, pressed && { backgroundColor: color.well }]}
      >
        <Text numberOfLines={2} style={[text.body, styles.title, state !== "todo" && { color: color.label }, state === "cancelled" && styles.struck]}>
          {task.title}
        </Text>
        {count && state === "todo" && (
          <View style={styles.count}>
            {Array.from({ length: count.of }, (_, i) => (
              <MiniSquare key={i} tone={tone} filled={i < count.done} />
            ))}
          </View>
        )}
        {!!meta && <Text style={[text.meta, state !== "todo" && { color: color.label }]}>{meta}</Text>}
      </Pressable>
    </View>
  );
}

function Glow() {
  const light = useSharedValue(0);
  useEffect(() => {
    light.value = withSequence(withTiming(1, { duration: 150 }), withDelay(500, withTiming(0, { duration: 600 })));
  }, [light]);
  const style = useAnimatedStyle(() => ({ opacity: light.value }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, style]} />;
}

const styles = StyleSheet.create({
  glow: { backgroundColor: color.fillPressed, borderRadius: radius.card },
  // 13 = the check's target around its circle: it hangs into the margin, so circles line up with the labels.
  row: { flexDirection: "row", alignItems: "center", marginHorizontal: -13, minHeight: TOUCH, borderRadius: radius.card },
  doneRow: { backgroundColor: color.raised, marginTop: 2 },
  body: {
    flex: 1,
    minHeight: TOUCH,
    paddingVertical: 8,
    paddingRight: 13,
    borderRadius: radius.card,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    columnGap: 10,
    rowGap: 2,
  },
  title: { flexGrow: 1, maxWidth: "100%", color: color.white },
  struck: { textDecorationLine: "line-through" },
  count: { flexDirection: "row", flexWrap: "wrap", gap: 3, maxWidth: "100%" },
});
