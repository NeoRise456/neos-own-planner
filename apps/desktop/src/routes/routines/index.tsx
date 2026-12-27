import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type Consistency, type LocalDate, type Routine, routineStatus, todayOf } from "@planner/core";
import { useData } from "@planner/data/react";
import { useClock } from "@/lib/clock";
import { useRoutineModel, useRoutineScores } from "@/lib/data-hooks";
import { usePageScroll } from "@/lib/page-scroll";
import { usePlanLock } from "@/lib/plan-lock";
import { groupRoutines, periodLabel, timeLeftLabel } from "@/lib/routine-view";
import type { Tone } from "@/lib/tones";
import { useUi } from "@/stores/ui";
import { Button } from "@/components/ui/button";
import { EmptyState, Loader, Progress } from "@/components/ui/bits";
import { PlusIcon } from "@/components/ui/icons";
import { ToneMark } from "@/components/ui/task-visuals";
import { NewRoutineDialog } from "@/components/app/dialogs";
import { CardGrid, CardGroup, ListCard, ListHeading, YearFold } from "@/components/app/list-page";
import { PlanLockNote } from "@/components/app/plan-lock";

export const Route = createFileRoute("/routines/")({ component: RoutinesIndex });

/**
 * Every routine as a card, in three groups: active, drafts, ended (order: lib/routine-view
 * `groupRoutines`). Ended ones pile up, so their cards are small and fold by year: the
 * latest year is open, the others open on a click.
 */
function RoutinesIndex() {
  const { repos, unavailable } = useData();
  const clock = useClock();
  const today = todayOf(clock);
  const { routines, entries, isLoading } = useRoutineModel();
  const scores = useRoutineScores(routines, entries, clock);
  const groups = useMemo(() => groupRoutines(routines, today), [routines, today]);
  const entryCount = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of entries) if (e.removedFrom === undefined || e.removedFrom > today) n.set(e.routineId, (n.get(e.routineId) ?? 0) + 1);
    return n;
  }, [entries, today]);
  const { endedYears, set } = useUi();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const locked = usePlanLock() !== null;
  const main = usePageScroll("/routines", !isLoading, { remember: true });

  if (!repos) return <EmptyState className="flex-1 pt-24" glyph="Ro" title="Nothing can be saved here" body={unavailable} />;
  if (isLoading)
    return (
      <main className="flex flex-1 justify-center pt-24">
        <Loader label="Loading routines" />
      </main>
    );

  const dialog = (
    <NewRoutineDialog open={creating} onOpenChange={setCreating} onCreated={(id) => navigate({ to: "/routines/$routineId", params: { routineId: id } })} />
  );
  if (routines.length === 0)
    return (
      <main className="min-w-0 flex-1 px-12 pt-11">
        <EmptyState
          className="pt-20"
          glyph="Ro"
          title="No routines yet"
          body="A routine is a group of things that repeat, with a purpose and an end date: an exercise plan, a uni term, a morning routine."
          actions={
            <Button variant="primary" size="lg" disabled={locked} onClick={() => setCreating(true)}>
              <PlusIcon />
              New routine
            </Button>
          }
        />
        <PlanLockNote className="mx-auto w-fit" />
        {dialog}
      </main>
    );

  const { active, drafts, ended } = groups;
  const endedCount = ended.reduce((n, y) => n + y.routines.length, 0);
  const summary = [`${active.length} active`, drafts.length && `${drafts.length} ${drafts.length === 1 ? "draft" : "drafts"}`, endedCount && `${endedCount} ended`]
    .filter(Boolean)
    .join(" · ");
  const endedCard = (r: Routine) => <EndedCard key={r.id} routine={r} today={today} score={scores.get(r.id)} />;

  return (
    <main ref={main} className="min-w-0 flex-1 px-12 pt-11 pb-20">
      <div className="mx-auto max-w-[1020px]">
        <ListHeading title="Routines" summary={summary} action="New routine" onAction={() => setCreating(true)} />

        <CardGroup label="Active" order="First to end first" empty={active.length === 0 && "Nothing is running. Publish a draft, or duplicate an ended routine to start it again."}>
          <CardGrid>
            {active.map((r) => (
              <ActiveCard key={r.id} routine={r} today={today} score={scores.get(r.id)} entries={entryCount.get(r.id) ?? 0} />
            ))}
          </CardGrid>
        </CardGroup>

        {drafts.length > 0 && (
          <CardGroup label="Drafts" order="First to start first">
            <CardGrid>
              {drafts.map((r) => (
                <DraftCard key={r.id} routine={r} today={today} entries={entryCount.get(r.id) ?? 0} />
              ))}
            </CardGrid>
          </CardGroup>
        )}

        {ended.length > 0 && (
          <CardGroup label="Ended" order="Latest first">
            {ended.length === 1 ? (
              <CardGrid>{ended[0]!.routines.map(endedCard)}</CardGrid>
            ) : (
              ended.map(({ year, routines: list }, i) => {
                const open = endedYears[year] ?? i === 0;
                return (
                  <YearFold key={year} year={year} count={list.length} open={open} onToggle={() => set({ endedYears: { ...endedYears, [year]: !open } })}>
                    {list.map(endedCard)}
                  </YearFold>
                );
              })
            )}
          </CardGroup>
        )}
      </div>
      {dialog}
    </main>
  );
}

const entriesLabel = (n: number) => (n === 0 ? "No entries yet" : `${n} ${n === 1 ? "entry" : "entries"}`);
const percent = (score?: Consistency) => (score?.rate == null ? null : Math.round(score.rate * 100));

function CardTitle({ routine, filled }: { routine: Routine; filled: boolean }) {
  return (
    <span className="flex min-w-0 items-start gap-3">
      <span className="pt-[5px]">
        <ToneMark tone={(routine.color ?? "stone") as Tone} filled={filled} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="read truncate text-[18px] leading-6 font-extrabold tracking-[-.01em] text-fg-white" title={routine.title}>
          {routine.title}
        </span>
        {/* Always a line, so the cards of a row line up. */}
        <span className="read truncate text-[14px] leading-5 text-fg-secondary" title={routine.purpose}>
          {routine.purpose || "\u00A0"}
        </span>
      </span>
    </span>
  );
}

/** Running or about to start: how it's going and how long is left. */
function ActiveCard({ routine, today, score, entries }: { routine: Routine; today: LocalDate; score?: Consistency; entries: number }) {
  const pct = percent(score);
  const running = routineStatus(routine, today) === "active";
  return (
    <ListCard to="/routines/$routineId" params={{ routineId: routine.id }}>
      <CardTitle routine={routine} filled={running} />
      <span className="mt-auto flex flex-col gap-2.5">
        <span className="flex items-baseline justify-between gap-3">
          <span className="read text-[28px] leading-7 font-extrabold tracking-[-.02em] text-fg-white tabular-nums">{pct === null ? "—" : `${pct}%`}</span>
          <span className="font-ui text-[12px] text-fg">{timeLeftLabel(routine, today)}</span>
        </span>
        <Progress thin value={pct ?? 0} label={`Consistency of ${routine.title}`} />
        <span className="flex justify-between gap-3 font-ui text-[11px] leading-[14px] text-fg-label">
          <span>{periodLabel(routine, today)}</span>
          <span className="shrink-0">{entriesLabel(entries)}</span>
        </span>
      </span>
    </ListCard>
  );
}

function DraftCard({ routine, today, entries }: { routine: Routine; today: LocalDate; entries: number }) {
  return (
    <ListCard to="/routines/$routineId" params={{ routineId: routine.id }}>
      <CardTitle routine={routine} filled={false} />
      <span className="mt-auto flex justify-between gap-3 font-ui text-[11px] leading-[14px] text-fg-label">
        <span>{periodLabel(routine, today)}</span>
        <span className="shrink-0">{entries ? `${entriesLabel(entries)} ready` : entriesLabel(0)}</span>
      </span>
    </ListCard>
  );
}

/** Over: its name, when it was, and what it came to. */
function EndedCard({ routine, today, score }: { routine: Routine; today: LocalDate; score?: Consistency }) {
  const pct = percent(score);
  return (
    <ListCard quiet to="/routines/$routineId" params={{ routineId: routine.id }}>
      <span className="flex min-w-0 items-baseline gap-3">
        <span className="read min-w-0 flex-1 truncate text-[15px] leading-5 font-bold text-fg" title={routine.title}>
          {routine.title}
        </span>
        <span className="shrink-0 font-ui text-[13px] text-fg-secondary tabular-nums">{pct === null ? "—" : `${pct}%`}</span>
      </span>
      <span className="font-ui text-[11px] leading-[14px] text-fg-label">{periodLabel(routine, today)}</span>
    </ListCard>
  );
}
