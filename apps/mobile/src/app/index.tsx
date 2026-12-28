/** Todo: a day's tasks (the desktop's `routes/todo.tsx`, in one column). */
import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, View } from "react-native";
import { type DaySummary, type Tag, type Task, addDays, diffDays, daySummary, filterTodoDay, formatDuration, todayOf } from "@planner/core";
import { groupCounts, type TaskView, useClock, usePalette, useTodoDay, viewOf } from "@planner/app";
import { useData } from "@planner/data/react";
import { format, parseISO } from "date-fns";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { SlideInLeft, SlideInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { AccountAlert } from "@/account/alert";
import { production } from "@/data/servers";
import { nav } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { QuickAdd } from "@/task/quick-add";
import { TagFilter } from "@/task/tag-filter";
import { TaskRow } from "@/task/task-row";
import { color, radius, text, TOUCH } from "@/theme";
import { useFreshStart } from "@/todo/use-fresh-start";
import { useSteadyRows } from "@/todo/use-steady-rows";
import { EmptyState, Label, Loader, Progress, SectionHeader } from "@/ui/bits";
import { Button, RoundButton } from "@/ui/button";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, SettingsIcon } from "@/ui/icons";

type OpenSection = "missed" | "scheduled" | "during" | "anytime";
const SECTIONS: { key: OpenSection; label: string }[] = [
  { key: "missed", label: "Missed" },
  { key: "scheduled", label: "Scheduled" },
  { key: "during", label: "During the day" },
  { key: "anytime", label: "Anytime" },
];

type Row = { view: TaskView; count?: { done: number; of: number } };
const idOf = (row: Row) => row.view.task.id;

type FoldedKey = "done" | "cancelled";
/** What the list draws, one after another: only what's in view is drawn. */
type Item = { key: string } & (
  | { kind: "section"; section: OpenSection; label: string }
  | { kind: "folded"; section: FoldedKey; label: string; count: number; open: boolean }
  | { kind: "row"; row: Row }
);

/**
 * Split screen or a floating window, with the keyboard open: the list and the add bar come first.
 * Below `LOW` dp the summary and the progress bar leave; below `TINY`, the day too.
 */
const LOW = 400;
const TINY = 300;

const countOf = (d: Record<OpenSection | "done", Task[]>) => d.missed.length + d.scheduled.length + d.during.length + d.anytime.length + d.done.length;

function sectionNote(key: OpenSection, tasks: Task[]): string {
  if (key === "missed") return "still tickable";
  if (key === "anytime") return "no date";
  const s = daySummary(tasks);
  const minutes = key === "scheduled" ? s.scheduledMinutes : s.floatingMinutes;
  return [minutes > 0 && formatDuration(minutes), s.untimed > 0 && `${s.untimed} untimed`].filter(Boolean).join(" + ");
}

/** "Scheduled 3h · During the day 20m · +4 untimed" (empty parts left out). */
function summaryLine(s: DaySummary): string {
  return [
    s.scheduledMinutes > 0 && `Scheduled ${formatDuration(s.scheduledMinutes)}`,
    s.floatingMinutes > 0 && `During the day ${formatDuration(s.floatingMinutes)}`,
    s.untimed > 0 && `+${s.untimed} untimed`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export default function Todo() {
  const insets = useSafeAreaInsets();
  const { repos, unavailable } = useData();
  const clock = useClock();
  const palette = usePalette();
  const { day: chosenDay, tagFilter: chosenTag, showDone, showCancelled, added, set } = useUi();
  useFreshStart();
  const [room, setRoom] = useState(Infinity);
  // A filter on a tag that was deleted or merged away since is no filter.
  const tagFilter = chosenTag && palette.tags.has(chosenTag) ? chosenTag : null;

  const today = todayOf(clock);
  const day = chosenDay ?? today;
  const away = diffDays(today, day);
  const { todo: wholeDay, tasks: dayTasks, isLoading, error } = useTodoDay(day, clock);
  const todo = useMemo(() => filterTodoDay(wholeDay, tagFilter), [wholeDay, tagFilter]);
  const dayTags = useMemo(() => {
    const all = [wholeDay.missed, wholeDay.scheduled, wholeDay.during, wholeDay.anytime, wholeDay.done, wholeDay.cancelled].flat();
    const ids = new Set(all.flatMap((t) => t.tags));
    if (tagFilter) ids.add(tagFilter);
    return [...ids]
      .map((id) => palette.tags.get(id))
      .filter((t): t is Tag => !!t)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [wholeDay, tagFilter, palette.tags]);

  const rows = useMemo(() => {
    const plain = (tasks: Task[]): Row[] => tasks.map((t) => ({ view: viewOf(t, day, clock, palette) }));
    return {
      missed: plain(todo.missed),
      scheduled: plain(todo.scheduled),
      during: groupCounts(todo.during, dayTasks, palette).map(({ task, count }): Row => ({ view: viewOf(task, day, clock, palette), count })),
      anytime: plain(todo.anytime),
      done: plain(todo.done),
      cancelled: plain(todo.cancelled),
    };
  }, [todo, dayTasks, day, clock, palette]);

  const { shown, tap } = useSteadyRows(rows, idOf);
  const items = useMemo(() => {
    const out: Item[] = [];
    const add = (list: Row[]) => out.push(...list.map((row): Item => ({ kind: "row", key: idOf(row), row })));
    for (const { key, label } of SECTIONS) {
      if (!shown[key].length) continue;
      out.push({ kind: "section", key: `section-${key}`, section: key, label });
      add(shown[key]);
    }
    const folded = (section: FoldedKey, label: string, open: boolean) => {
      if (!shown[section].length) return;
      out.push({ kind: "folded", key: `section-${section}`, section, label, count: shown[section].length, open });
      if (open) add(shown[section]);
    };
    folded("done", "Done", showDone);
    folded("cancelled", "Cancelled", showCancelled);
    return out;
  }, [shown, showDone, showCancelled]);

  const counted = countOf(todo);
  const hidden = countOf(wholeDay) - counted;
  const dayLabel = away === 0 ? "Today" : away === 1 ? "Tomorrow" : away === -1 ? "Yesterday" : format(parseISO(day), "yyyy");
  const summary = summaryLine(todo.summary);
  const filterName = tagFilter ? palette.tags.get(tagFilter)?.name : undefined;

  const turn = (days: number) => {
    const next = addDays(day, days);
    set({ day: next === today ? null : next });
  };
  const swipe = usePanGesture({
    // Three fingers are ColorOS's screenshot; it takes the gesture away (`canceled`) if it's late to notice.
    maxPointers: 1,
    activeOffsetX: [-24, 24],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      if (!e.canceled && Math.abs(e.translationX) > 60) scheduleOnRN(turn, e.translationX < 0 ? 1 : -1);
    },
  });

  // The list comes in from the side it was on, so a swipe is never missed.
  const drawnDay = useRef(day);
  const from = day === drawnDay.current ? undefined : day > drawnDay.current ? SlideInRight.duration(180) : SlideInLeft.duration(180);
  useEffect(() => {
    drawnDay.current = day;
  }, [day]);

  const listRef = useRef<FlatList<Item>>(null);
  const addedAt = added ? items.findIndex((i) => i.key === added) : -1;
  useEffect(() => {
    if (addedAt < 0) return;
    listRef.current?.scrollToIndex({ index: addedAt, viewPosition: 0.5 });
    const done = setTimeout(() => set({ added: null }), 1500);
    return () => clearTimeout(done);
  }, [addedAt, set]);

  function renderItem({ item }: { item: Item }) {
    if (item.kind === "row") return <TaskRow view={item.row.view} count={item.row.count} day={day} lit={item.key === added} onTap={tap} />;
    if (item.kind === "section")
      return (
        <View style={styles.section}>
          <SectionHeader label={item.label} right={sectionNote(item.section, todo[item.section])} bright={item.section === "missed"} />
        </View>
      );
    const toggle = () => set(item.section === "done" ? { showDone: !showDone } : { showCancelled: !showCancelled });
    return <Folded label={item.label} count={item.count} open={item.open} onToggle={toggle} />;
  }

  return (
    // Its "padding" replaces the bottom padding of its own style, so the screen's goes inside.
    <KeyboardAvoidingView behavior="padding" style={styles.screen} keyboardVerticalOffset={-insets.bottom}>
      <View style={styles.fill} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
        {room < TINY ? (
          <View style={{ height: insets.top }} />
        ) : (
          <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
            <View style={styles.bar}>
              <View style={styles.dayLabel}>
                {away === 0 ? <Label>{dayLabel}</Label> : <Text style={[text.label, styles.otherDay]}>{dayLabel}</Text>}
                {!production && <Text style={[text.label, styles.dev]}>Dev</Text>}
              </View>
              <AccountAlert />
              <RoundButton plain label="Settings" icon={SettingsIcon} onPress={nav.settings} />
            </View>
            <View style={styles.dayRow}>
              <Pressable accessibilityRole="button" accessibilityHint="Go to a day" onPress={nav.goToDay} style={styles.date}>
                <Text style={[text.title, styles.dateText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {format(parseISO(day), "EEEE d MMM")}
                </Text>
                <ChevronDownIcon color={color.label} />
              </Pressable>
              <RoundButton label="Previous day" icon={ChevronLeftIcon} onPress={() => turn(-1)} />
              <RoundButton label="Next day" icon={ChevronRightIcon} onPress={() => turn(1)} />
            </View>
            {filterName && (
              <Pressable accessibilityRole="button" accessibilityHint="Shows every task" hitSlop={8} onPress={() => set({ tagFilter: null })} style={styles.only}>
                <Text style={[text.meta, styles.onlyText]} numberOfLines={1}>
                  {`Only ${filterName}${hidden > 0 ? ` · ${hidden} hidden` : ""}`}
                </Text>
                <Text style={[text.meta, { color: color.white }]}>Show all</Text>
              </Pressable>
            )}
            {!!summary && room >= LOW && (
              <Text style={[text.meta, { color: color.label }]} numberOfLines={1}>
                {summary}
              </Text>
            )}
            {counted > 0 && room >= LOW && (
              <View style={styles.progress}>
                <Progress value={(todo.done.length / counted) * 100} label={`Done ${dayLabel.toLowerCase()}`} />
                <Text style={text.meta}>{`${todo.done.length} of ${counted} done`}</Text>
              </View>
            )}
          </View>
        )}

        <GestureDetector gesture={swipe}>
          <View style={styles.fill}>
            <Animated.View key={day} entering={from} style={styles.fill}>
              <FlatList
                ref={listRef}
                data={items}
                renderItem={renderItem}
                keyExtractor={(i) => i.key}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                initialNumToRender={16}
                // Not drawn yet: go near it, and then to it.
                onScrollToIndexFailed={({ index, averageItemLength }) => {
                  listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
                  setTimeout(() => listRef.current?.scrollToIndex({ index, viewPosition: 0.5 }), 60);
                }}
                ListHeaderComponent={
                  <>
                    {dayTags.length > 0 && <TagFilter tags={dayTags} selected={tagFilter} onSelect={(id) => set({ tagFilter: id })} />}
                    {!repos ? (
                      <EmptyState glyph="Db" title="Nothing can be saved here" body={unavailable} />
                    ) : error ? (
                      <EmptyState glyph="Db" title="The tasks couldn't be read" body={error.message} />
                    ) : isLoading ? (
                      <Loader label="Loading tasks" />
                    ) : (
                      counted + todo.cancelled.length === 0 && (
                        <Text style={[text.meta, styles.nothing]}>{filterName ? `Nothing tagged “${filterName}” on this day` : "Nothing planned for the day"}</Text>
                      )
                    )}
                  </>
                }
                ListFooterComponent={
                  away !== 0 ? (
                    <View style={styles.today}>
                      <Button label="Back to today" onPress={() => set({ day: null })} />
                    </View>
                  ) : undefined
                }
              />
            </Animated.View>
          </View>
        </GestureDetector>

        {repos && (
          <View style={[styles.add, { paddingBottom: insets.bottom + 8 }]}>
            <QuickAdd day={day} today={today} tagId={tagFilter} />
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

/** Done and Cancelled: a header that opens and closes its rows. */
function Folded({ label, count, open, onToggle }: { label: string; count: number; open: boolean; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${label}, ${count}`}
      onPress={onToggle}
      style={[styles.section, styles.foldedHeader]}
    >
      <Label>{`${label} ${count}`}</Label>
      <Text style={[text.meta, { color: color.label }]}>{open ? "Hide" : "Show"}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 },
  top: { paddingHorizontal: 20, paddingBottom: 14, gap: 8 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dayLabel: { flexDirection: "row", alignItems: "center", gap: 10 },
  /** Not today: it has to be seen, the lists look alike. */
  otherDay: { color: color.bg, backgroundColor: color.white, borderRadius: radius.chip, paddingHorizontal: 7, paddingVertical: 3, overflow: "hidden" },
  dev: { color: color.danger },
  only: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 32 },
  onlyText: { flexShrink: 1, color: color.white },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  date: { flex: 1, minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 8 },
  dateText: { flexShrink: 1 },
  progress: { flexDirection: "row", alignItems: "center", gap: 12 },
  content: { paddingHorizontal: 20, paddingBottom: 32, flexGrow: 1 },
  nothing: { color: color.label, marginTop: 20 },
  section: { marginTop: 20 },
  foldedHeader: {
    minHeight: TOUCH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: color.lineSoft,
  },
  today: { marginTop: 28, alignItems: "center" },
  add: { paddingHorizontal: 20, paddingTop: 8, borderTopWidth: 1, borderTopColor: color.lineFaint, backgroundColor: color.bg },
});
