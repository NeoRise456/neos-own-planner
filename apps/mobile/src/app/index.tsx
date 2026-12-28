/** Todo: a day's tasks (the desktop's `routes/todo.tsx`, in one column). */
import { type ReactNode, useMemo } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { type DaySummary, type Tag, type Task, addDays, daySummary, filterTodoDay, formatDuration, todayOf } from "@planner/core";
import { groupCounts, type TaskView, useClock, usePalette, useTodoDay, viewOf } from "@planner/app";
import { useData } from "@planner/data/react";
import { format, parseISO } from "date-fns";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { AccountAlert } from "@/account/alert";
import { nav } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { QuickAdd } from "@/task/quick-add";
import { TagFilter } from "@/task/tag-filter";
import { TaskRow } from "@/task/task-row";
import { color, text, TOUCH } from "@/theme";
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
  const { dayOffset, tagFilter: chosenTag, showDone, showCancelled, set } = useUi();
  // A filter on a tag that was deleted or merged away since is no filter.
  const tagFilter = chosenTag && palette.tags.has(chosenTag) ? chosenTag : null;

  const day = addDays(todayOf(clock), dayOffset);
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

  const counted = todo.missed.length + todo.scheduled.length + todo.during.length + todo.anytime.length + todo.done.length;
  const dayLabel = dayOffset === 0 ? "Today" : dayOffset === 1 ? "Tomorrow" : dayOffset === -1 ? "Yesterday" : format(parseISO(day), "yyyy");
  const summary = summaryLine(todo.summary);
  const filterName = tagFilter ? palette.tags.get(tagFilter)?.name : undefined;

  const turn = (days: number) => useUi.setState((s) => ({ dayOffset: s.dayOffset + days }));
  const swipe = usePanGesture({
    activeOffsetX: [-24, 24],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      if (Math.abs(e.translationX) > 60) scheduleOnRN(turn, e.translationX < 0 ? 1 : -1);
    },
  });

  const list = (r: Row[]) => r.map(({ view, count }) => <TaskRow key={view.task.id} view={view} count={count} day={day} />);

  return (
    // Its "padding" replaces the bottom padding of its own style, so the screen's goes inside.
    <KeyboardAvoidingView behavior="padding" style={styles.screen} keyboardVerticalOffset={-insets.bottom}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.bar}>
          <Label>{dayLabel}</Label>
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
        {!!summary && (
          <Text style={[text.meta, { color: color.label }]} numberOfLines={1}>
            {summary}
          </Text>
        )}
        {counted > 0 && (
          <View style={styles.progress}>
            <Progress value={(todo.done.length / counted) * 100} label={`Done ${dayLabel.toLowerCase()}`} />
            <Text style={text.meta}>{`${todo.done.length} of ${counted} done`}</Text>
          </View>
        )}
      </View>

      <GestureDetector gesture={swipe}>
        <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
          {SECTIONS.map(({ key, label }) =>
            rows[key].length ? (
              <View key={key} style={styles.section}>
                <SectionHeader label={label} right={sectionNote(key, todo[key])} bright={key === "missed"} />
                {list(rows[key])}
              </View>
            ) : null,
          )}
          <Folded label="Done" count={rows.done.length} open={showDone} onToggle={() => set({ showDone: !showDone })}>
            {list(rows.done)}
          </Folded>
          <Folded label="Cancelled" count={rows.cancelled.length} open={showCancelled} onToggle={() => set({ showCancelled: !showCancelled })}>
            {list(rows.cancelled)}
          </Folded>
          {dayOffset !== 0 && (
            <View style={styles.today}>
              <Button label="Back to today" onPress={() => set({ dayOffset: 0 })} />
            </View>
          )}
        </ScrollView>
      </GestureDetector>

      {repos && (
        <View style={[styles.add, { paddingBottom: insets.bottom + 8 }]}>
          <QuickAdd day={day} dayOffset={dayOffset} tagId={tagFilter} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** Done and Cancelled: a header that opens and closes its rows. */
function Folded({ label, count, open, onToggle, children }: { label: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  if (!count) return null;
  return (
    <View style={styles.section}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${label}, ${count}`} onPress={onToggle} style={styles.foldedHeader}>
        <Label>{`${label} ${count}`}</Label>
        <Text style={[text.meta, { color: color.label }]}>{open ? "Hide" : "Show"}</Text>
      </Pressable>
      {open && children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 },
  top: { paddingHorizontal: 20, paddingBottom: 14, gap: 8 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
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
