/**
 * One routine (the desktop's `routes/routines/$routineId.tsx`): its state, how it's going, its
 * entries, and what can be done to it. What that is in each state, and why not, is `routineSteps`
 * (@planner/app) over core's rules. Main things at the bottom, the rest in •••.
 */
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type RoutineStatus, routineConsistency, routineStatus, todayOf } from "@planner/core";
import {
  datesForm,
  entriesLabel,
  glyphOf,
  liveEntries,
  periodLabel,
  routineQuestion,
  type RoutineStep,
  routineSteps,
  routineTone,
  statusLabel,
  takeRoutineStep,
  useClock,
  usePlanLock,
} from "@planner/app";
import { useRepos } from "@planner/data/react";
import { actOk } from "@/lib/act";
import { goBack, nav } from "@/lib/nav";
import { EntryRow } from "@/routine/entry-row";
import { type OpenRoutine, RouteRoutine } from "@/routine/route-routine";
import { ConsistencyCard, DraftNote } from "@/routine/routine-state-card";
import { color, font, text } from "@/theme";
import { EmptyState, SectionHeader, ToneMark } from "@/ui/bits";
import { Button } from "@/ui/button";
import { Confirm } from "@/ui/confirm";
import { CalendarIcon, CopyIcon, FlagIcon, PencilIcon, PlusIcon, TrashIcon } from "@/ui/icons";
import { DetailScreen } from "@/ui/list-page";
import { Menu, type MenuItem } from "@/ui/menu";
import { PlanLockNote } from "@/ui/plan-lock";

const INK: Record<RoutineStatus, string> = { draft: color.secondary, upcoming: color.white, active: color.white, ended: color.label };

export default function RoutineRoute() {
  return <RouteRoutine frame={(state, last) => <DetailScreen title={last?.title ?? ""}>{state}</DetailScreen>}>{(open) => <RoutineScreen {...open} />}</RouteRoutine>;
}

function RoutineScreen({ routine, entries, saved }: OpenRoutine) {
  const repos = useRepos();
  const clock = useClock();
  const today = todayOf(clock);
  const locked = usePlanLock() !== null;
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<RoutineStep | null>(null);
  const stats = useMemo(() => routineConsistency({ routine, entries, saved, now: clock }), [routine, entries, saved, clock]);

  const { id } = routine;
  const status = routineStatus(routine, today);
  const draft = status === "draft";
  const ended = status === "ended";
  const live = liveEntries(entries, today);
  const steps = routineSteps(routine, live.length, saved, clock);
  const dates = datesForm(routine).title;

  async function take(step: RoutineStep, done: string) {
    if ((await actOk(takeRoutineStep(step, id, repos.routines), done)) && step === "delete") goBack();
  }

  const edit = () => nav.editRoutine(id);
  const changeDates = () => nav.routineDates(id, "dates");
  const duplicate = () => nav.routineDates(id, "duplicate");
  /** Missing where it makes no sense; there but off, with why, when it can't be done now. */
  const step = (kind: RoutineStep, item: Pick<MenuItem, "label" | "icon" | "danger" | "note">): MenuItem[] => {
    const why = steps[kind];
    return why === undefined ? [] : [{ ...item, note: why ?? item.note, disabled: locked || why !== null, onPress: () => setAsking(kind) }];
  };
  const items: MenuItem[] = [
    ...(ended ? [{ label: "Edit", icon: PencilIcon, disabled: locked, onPress: edit }] : []),
    ...(draft || ended ? [{ label: dates, icon: CalendarIcon, disabled: locked, onPress: changeDates }] : []),
    ...(ended ? [] : [{ label: "Duplicate", note: "A new draft with the same entries and new dates.", icon: CopyIcon, disabled: locked, onPress: duplicate }]),
    ...step("end", { label: "End today", icon: FlagIcon, note: "Nothing new after today. Its history stays." }),
    ...step("unpublish", { label: "Back to draft", icon: PencilIcon, note: "Published by mistake? Nothing in it is done yet." }),
    ...step("delete", { label: draft ? "Delete draft" : "Delete", icon: TrashIcon, danger: true }),
  ];

  return (
    <DetailScreen
      title={routine.title}
      heading={
        <View style={styles.status}>
          <ToneMark tone={routineTone(routine)} filled={!ended && !draft} dim={ended} />
          <Text style={[text.ui, styles.shrink, { color: INK[status] }]}>{statusLabel(routine, status, today)}</Text>
        </View>
      }
      under={
        <>
          {!!routine.purpose && <Text style={styles.purpose}>{routine.purpose}</Text>}
          <Text style={[text.meta, styles.grey]}>{periodLabel(routine, today)}</Text>
        </>
      }
      onMenu={() => setMenu(true)}
      actions={
        draft ? (
          <>
            <Button grow variant="primary" label="Publish" disabled={locked || steps.publish !== null} onPress={() => setAsking("publish")} />
            <Button grow label="Edit" disabled={locked} onPress={edit} />
          </>
        ) : ended ? (
          <Button grow variant="primary" icon={CopyIcon} label="Duplicate to restart" disabled={locked} onPress={duplicate} />
        ) : (
          <>
            <Button grow label="Edit" disabled={locked} onPress={edit} />
            <Button grow label={dates} disabled={locked} onPress={changeDates} />
          </>
        )
      }
    >
      <PlanLockNote />
      {draft ? <DraftNote entries={live.length} waiting={steps.publish} /> : <ConsistencyCard score={stats.overall} status={status} />}

      <View>
        <SectionHeader label="Entries" right={live.length ? entriesLabel(live.length) : undefined} />
        {live.length === 0 && (
          <EmptyState glyph={glyphOf(routine.title)} title="No entries yet" body="Entries are what the routine repeats: Gym on Mon, Wed and Fri, or Water 4 times a day.">
            {!ended && <Button icon={PlusIcon} label="Add the first entry" disabled={locked} onPress={() => nav.newEntry(id)} />}
          </EmptyState>
        )}
        {live.map((e) => (
          <EntryRow
            key={e.id}
            entry={e}
            routine={routine}
            saved={saved}
            clock={clock}
            score={stats.byEntry.get(e.id)}
            published={!draft}
            over={ended}
            locked={locked}
            onOpen={ended ? undefined : () => nav.editEntry(id, e.id)}
          />
        ))}
        {live.length > 0 && !ended && (
          <View style={styles.add}>
            <Button icon={PlusIcon} label="Add entry" disabled={locked} onPress={() => nav.newEntry(id)} />
          </View>
        )}
      </View>

      {menu && <Menu label={routine.title} note={<PlanLockNote />} items={items} onClosed={() => setMenu(false)} />}
      {asking && <Asked step={asking} routine={routine} today={today} onClosed={() => setAsking(null)} onYes={take} />}
    </DetailScreen>
  );
}

function Asked({ step, routine, today, onClosed, onYes }: { step: RoutineStep; routine: OpenRoutine["routine"]; today: string; onClosed: () => void; onYes: (step: RoutineStep, done: string) => void }) {
  const { done, ...question } = routineQuestion(step, routine, today);
  return <Confirm {...question} onClosed={onClosed} onConfirm={() => onYes(step, done)} />;
}

const styles = StyleSheet.create({
  status: { flexDirection: "row", alignItems: "center", gap: 10 },
  shrink: { flexShrink: 1 },
  purpose: { fontFamily: font.read, fontSize: 16, lineHeight: 22, color: color.secondary, includeFontPadding: false },
  grey: { color: color.label },
  add: { flexDirection: "row", marginTop: 14 },
});
