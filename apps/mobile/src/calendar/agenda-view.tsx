/** The coming days, one after another, from the chosen one. More are worked out as it's scrolled. */
import { memo, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { addDays, type LocalDate } from "@planner/core";
import { agendaDayLabel, agendaReader, type AgendaRow, dayLabel, gapLabel, tagsOf, useRoutineModel } from "@planner/app";
import { useData, useLive } from "@planner/data/react";
import { TagFilter } from "@/task/tag-filter";
import { color, text, TOUCH } from "@/theme";
import { EmptyState, Loader } from "@/ui/bits";
import { ChevronRightIcon } from "@/ui/icons";
import { RoutineLine, TaskLine } from "./line";
import type { ViewProps } from "./view";

/** How far it goes. */
const DAYS = 365;
/** Rows worked out at first, and each time its end comes near. */
const ROWS = 50;

/** On another day it's another list, from its top. */
export function AgendaView(props: ViewProps) {
  return <Agenda key={props.day} {...props} />;
}

function Agenda({ day, today, clock, palette, tagFilter, onTag, onOpenDay }: ViewProps) {
  const { repos } = useData();
  const to = addDays(day, DAYS);
  const oneOffs = useLive(repos ? repos.tasks.between(day, to) : null);
  const saved = useLive(repos ? repos.tasks.savedCopies(day, to) : null);
  const { routines, entries, isLoading } = useRoutineModel();
  const [atLeast, setAtLeast] = useState(ROWS);
  const read = useMemo(
    () => agendaReader({ oneOffs: oneOffs.data, saved: saved.data, routines, entries, from: day, to, today, tagId: tagFilter, palette }),
    [oneOffs.data, saved.data, routines, entries, day, to, today, tagFilter, palette],
  );
  const page = useMemo(() => read(atLeast), [read, atLeast]);
  const tags = useMemo(() => tagsOf(page.tasks, palette.tags, tagFilter), [page.tasks, palette.tags, tagFilter]);

  const error = oneOffs.error ?? saved.error;
  if (error) return <EmptyState glyph="Db" title="The tasks couldn't be read" body={error.message} />;
  if (oneOffs.isLoading || saved.isLoading || isLoading) return <Loader label="Loading the agenda" />;

  function renderItem({ item: row }: { item: AgendaRow }) {
    if (row.kind === "gap") return <Text style={[text.meta, styles.gap]}>{gapLabel(row.from, row.to)}</Text>;
    if (row.kind === "day") return <DayHeading day={row.day} today={today} empty={row.empty} onOpen={onOpenDay} />;
    const { item } = row;
    if (item.kind === "routine") return <RoutineLine item={item} onPress={() => onOpenDay(row.day)} />;
    const deadline = item.kind === "deadline";
    return <TaskLine task={item.task} time={deadline ? item.task.dueTime : item.time} deadline={deadline} day={row.day} clock={clock} palette={palette} timed />;
  }

  return (
    <View style={styles.fill}>
      {tags.length > 0 && (
        <View style={styles.side}>
          <TagFilter tags={tags} selected={tagFilter} onSelect={onTag} />
        </View>
      )}
      <FlatList
        data={page.rows}
        renderItem={renderItem}
        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.content}
        initialNumToRender={16}
        onEndReachedThreshold={1.5}
        onEndReached={() => !page.done && setAtLeast(page.rows.length + ROWS)}
        ListFooterComponent={page.done ? <Text style={[text.meta, styles.end]}>{`Nothing else until ${dayLabel(to, today)}`}</Text> : <Loader label="Loading more days" />}
      />
    </View>
  );
}

const DayHeading = memo(function DayHeading({ day, today, empty, onOpen }: { day: LocalDate; today: LocalDate; empty: boolean; onOpen: (day: LocalDate) => void }) {
  const name = agendaDayLabel(day, today);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityHint="Opens the day"
        onPress={() => onOpen(day)}
        style={({ pressed }) => [styles.heading, pressed && { backgroundColor: color.well }]}
      >
        <Text style={[text.label, day === today ? { color: color.white } : { color: color.secondary }]}>{name}</Text>
        <ChevronRightIcon color={color.label} size={11} />
      </Pressable>
      {empty && <Text style={[text.meta, styles.nothing]}>Nothing planned</Text>}
    </>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  side: { paddingHorizontal: 20 },
  content: { paddingHorizontal: 20, paddingBottom: 96 },
  heading: {
    minHeight: TOUCH,
    marginTop: 8,
    marginBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: color.lineSoft,
  },
  nothing: { color: color.label, paddingVertical: 12 },
  gap: { color: color.label, paddingTop: 20, paddingBottom: 4 },
  end: { color: color.label, paddingTop: 28, textAlign: "center" },
});
