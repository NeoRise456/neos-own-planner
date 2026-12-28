/** A day's 24 hours, scrolling. Touching an empty hour shows it; touching that makes a task there. */
import { useEffect, useMemo, useRef, useState } from "react";
import { type GestureResponderEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { type CalendarDay, type Clock, type LocalDate, minutesToTime, slotAt, splitDateTime, timeToMinutes } from "@planner/core";
import { hm, type Palette, placeBlocks } from "@planner/app";
import Animated from "react-native-reanimated";
import { nav } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { color, radius, text } from "@/theme";
import { PlusIcon } from "@/ui/icons";
import { Block, HOUR, topOf } from "./block";
import { useOpensAt } from "./opens-at";
import { useSlideIn } from "./use-swipe";

/** The shortest a block is drawn, so its title fits: core lays the others out around it. */
const SHORTEST_MIN = 25;
const NEW_TASK_MIN = 60;
/** Room under 24:00 for the last label, and for the + button over it. */
const END_ROOM = 96;

export function Hours({ data, today, clock, palette, tagFilter }: { data: CalendarDay; today: LocalDate; clock: Clock; palette: Palette; tagFilter: string | null }) {
  const { day } = data;
  const { width, fontScale } = useWindowDimensions();
  const opensAt = useOpensAt();
  const calOpened = useUi((s) => s.calOpened);
  const isToday = day === today;
  const now = timeToMinutes(splitDateTime(clock.at).time);
  const blocks = useMemo(() => placeBlocks(data, SHORTEST_MIN), [data]);
  const entering = useSlideIn(day);

  // Large text needs a wider column of hours, not taller hours.
  const labels = 44 * Math.max(1, fontScale);
  const column = width - 20 - labels - 12;

  // It opens on the hour of Settings, or, today and past it, with now a third of the way down.
  // Turning days keeps it where it was, so two mornings can be compared.
  const scroll = useRef<ScrollViewInstance>(null);
  const height = useRef(0);
  const openedAs = useRef(-1);
  const [first] = useState(() => ({ x: 0, y: topOf(opensAt * 60) }));
  function openOnTime() {
    if (!height.current || openedAs.current === calOpened) return;
    openedAs.current = calOpened;
    const start = topOf(opensAt * 60);
    scroll.current?.scrollTo({ y: isToday ? Math.max(start, topOf(now) - height.current / 3) : start, animated: false });
  }
  // Only when the calendar starts again on today.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(openOnTime, [calOpened]);

  /** The empty half hour touched last. */
  const [slot, setSlot] = useState<{ day: LocalDate; min: number } | null>(null);
  const shown = slot?.day === day ? slot.min : null;
  const touch = (e: GestureResponderEvent) => setSlot({ day, min: slotAt((e.nativeEvent.locationY / HOUR) * 60) });

  return (
    <ScrollView
      ref={scroll}
      style={styles.fill}
      contentOffset={first}
      contentContainerStyle={styles.content}
      onLayout={(e) => {
        height.current = e.nativeEvent.layout.height;
        openOnTime();
      }}
    >
      <Animated.View key={day} entering={entering} style={styles.grid}>
        <View style={{ width: labels }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: 25 }, (_, h) => {
            // The time now covers the label it's on.
            if (isToday && now > h * 60 - 12 && now < h * 60 + 35) return null;
            return (
              <Text key={h} style={[styles.hour, { top: topOf(h * 60) + 3 }]}>
                {hm(h * 60)}
              </Text>
            );
          })}
          {isToday && (
            <View style={[styles.pill, { top: topOf(now) - 9 * fontScale }]}>
              <Text style={[styles.pillText]}>{hm(now)}</Text>
            </View>
          )}
        </View>
        <View style={{ width: column, height: topOf(24 * 60) }}>
          {Array.from({ length: 25 }, (_, h) => (
            <View key={h} style={[styles.rule, { top: topOf(h * 60) }]} />
          ))}
          {/* For a finger only: the + button is always there, and says what it does. */}
          <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" onPress={touch} />
          {shown !== null && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`New task at ${minutesToTime(shown)}`}
              onPress={() => {
                setSlot(null);
                nav.newTask(day, "", { startTime: minutesToTime(shown), duration: NEW_TASK_MIN, tag: tagFilter ?? "" });
              }}
              hitSlop={{ bottom: 12 }}
              // It ends with the day, as the task will.
              style={({ pressed }) => [styles.slot, { top: topOf(shown) + 1, height: topOf(Math.min(NEW_TASK_MIN, 24 * 60 - shown)) - 2 }, pressed && { backgroundColor: color.fillPressed }]}
            >
              <PlusIcon size={10} color={color.white} />
              <Text style={[text.meta, { color: color.white }]}>{minutesToTime(shown)}</Text>
            </Pressable>
          )}
          {blocks.map((b) => (
            <Block key={b.task.id} block={b} width={column} day={day} clock={clock} palette={palette} />
          ))}
          {isToday && (
            <View style={[styles.now, { top: topOf(now) - 1 }]} accessible accessibilityLabel={`Now, ${hm(now)}`} pointerEvents="none">
              <View style={styles.dot} />
            </View>
          )}
        </View>
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingTop: 8, paddingBottom: END_ROOM },
  grid: { flexDirection: "row", paddingLeft: 20, paddingRight: 12 },
  hour: { ...text.label, position: "absolute", left: 0, letterSpacing: 0 },
  pill: { position: "absolute", left: 0, zIndex: 1, backgroundColor: color.white, borderRadius: radius.step, paddingHorizontal: 4, paddingVertical: 2 },
  pillText: { ...text.label, letterSpacing: 0, color: color.bg },
  rule: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: color.lineFaint },
  slot: {
    position: "absolute",
    left: 0,
    right: 4,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: color.muted,
    borderRadius: radius.card,
    backgroundColor: color.raised,
  },
  now: { position: "absolute", left: -2, right: 0, height: 2, zIndex: 50, backgroundColor: color.white },
  dot: { position: "absolute", left: -3, top: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: color.white },
});
