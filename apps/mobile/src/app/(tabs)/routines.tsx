/** Every routine as a card: active, drafts, then ended ones by year (the desktop's `routes/routines/index.tsx`). */
import { type ReactNode, useMemo, useState } from "react";
import { type Routine, todayOf } from "@planner/core";
import { entryCounts, groupRoutines, groupsSummary, useClock, useRoutineModel, useRoutineScores } from "@planner/app";
import { useData } from "@planner/data/react";
import { useIsFocused } from "expo-router";
import { nav } from "@/lib/nav";
import { ActiveCard, DraftCard, EndedCard } from "@/routine/routine-card";
import { EmptyState, Loader } from "@/ui/bits";
import { CardGroup, ListScreen, YearFold } from "@/ui/list-page";

export default function Routines() {
  const { repos, unavailable } = useData();
  const clock = useClock();
  const today = todayOf(clock);
  const { routines, entries, isLoading, error } = useRoutineModel();
  const scores = useRoutineScores(routines, entries, clock, useIsFocused());
  const groups = useMemo(() => groupRoutines(routines, today), [routines, today]);
  const counts = useMemo(() => entryCounts(entries, today), [entries, today]);
  /** Years opened or folded by hand; the latest one starts open. */
  const [years, setYears] = useState<Record<string, boolean>>({});
  const { active, drafts, ended } = groups;

  const screen = (body: ReactNode, summary?: string) => (
    <ListScreen title="Routines" summary={summary} action="New routine" onAction={nav.newRoutine}>
      {body}
    </ListScreen>
  );
  if (!repos) return screen(<EmptyState glyph="Ro" title="Nothing can be saved here" body={unavailable} />);
  if (error) return screen(<EmptyState glyph="Db" title="The routines couldn't be read" body={error.message} />);
  if (isLoading) return screen(<Loader label="Loading routines" />);
  if (routines.length === 0)
    return screen(
      <EmptyState
        glyph="Ro"
        title="No routines yet"
        body="A routine is a group of things that repeat, with a purpose and an end date: an exercise plan, a uni term, a morning routine."
      />,
    );

  const endedCard = (r: Routine) => <EndedCard key={r.id} routine={r} today={today} score={scores.get(r.id)} />;
  return screen(
    <>
      <CardGroup label="Active" order="First to end first" empty={active.length === 0 && "Nothing is running. Publish a draft, or duplicate an ended routine to start it again."}>
        {active.map((r) => (
          <ActiveCard key={r.id} routine={r} today={today} score={scores.get(r.id)} entries={counts.get(r.id) ?? 0} />
        ))}
      </CardGroup>
      {drafts.length > 0 && (
        <CardGroup label="Drafts" order="First to start first">
          {drafts.map((r) => (
            <DraftCard key={r.id} routine={r} today={today} entries={counts.get(r.id) ?? 0} />
          ))}
        </CardGroup>
      )}
      {ended.length > 0 && (
        <CardGroup label="Ended" order="Latest first">
          {ended.length === 1
            ? ended[0]!.routines.map(endedCard)
            : ended.map(({ year, routines: list }, i) => {
                const open = years[year] ?? i === 0;
                return (
                  <YearFold key={year} year={year} count={list.length} open={open} onToggle={() => setYears({ ...years, [year]: !open })}>
                    {list.map(endedCard)}
                  </YearFold>
                );
              })}
        </CardGroup>
      )}
    </>,
    groupsSummary(groups),
  );
}
