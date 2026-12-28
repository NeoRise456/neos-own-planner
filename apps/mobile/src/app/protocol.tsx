/**
 * One protocol (the desktop's `routes/protocols/$protocolId.tsx`): its steps, to read while doing it, and who uses it.
 * A tap on a step edits, moves or removes it; the box at the bottom adds more.
 */
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type Protocol, type ProtocolStatus, protocolUsage, todayOf } from "@planner/core";
import { deleteProtocolWarning, findStep, nobodyUsesIt, stepsLabel, type Tone, useClock, usePlanLock, useRoutineModel, whyKeepProtocol } from "@planner/app";
import { useLive, useRepos } from "@planner/data/react";
import { useIsFocused, useLocalSearchParams } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";
import { act, actOk } from "@/lib/act";
import { goBack } from "@/lib/nav";
import { AddStep, stepDraft } from "@/protocol/add-step";
import { MoveBar } from "@/protocol/move-bar";
import { StepRow } from "@/protocol/step-row";
import { useMovingStep } from "@/protocol/use-moving-step";
import { Uses } from "@/protocol/uses";
import { color, radius, text } from "@/theme";
import { EmptyState, Label, Loader, SectionHeader, ToneMark } from "@/ui/bits";
import { Confirm } from "@/ui/confirm";
import { PencilIcon, SortIcon, TrashIcon } from "@/ui/icons";
import { DetailScreen } from "@/ui/list-page";
import { Menu } from "@/ui/menu";
import { PlanLockNote } from "@/ui/plan-lock";
import { showMessage } from "@/ui/snackbar";
import { useGone } from "@/ui/use-gone";
import { WriteSheet } from "@/ui/write-sheet";

export default function ProtocolScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const repos = useRepos();
  const all = useLive(repos.protocols.all());
  /** Deleted from here: it stays drawn while the screen leaves. */
  const [deleted, setDeleted] = useState<Protocol | null>(null);
  const protocol = all.data.find((p) => p.id === id) ?? deleted;
  const { gone, behind } = useGone(!!protocol, all.isLoading);
  if (protocol) return <Page protocol={protocol} onDeleting={setDeleted} />;
  return (
    <DetailScreen title="Protocol">
      {all.error ? (
        <EmptyState glyph="Db" title="The protocol couldn't be read" body={all.error.message} />
      ) : !gone ? (
        <Loader label="Loading the protocol" />
      ) : (
        <EmptyState glyph="Pr" title="This protocol doesn't exist anymore" body={behind ? "It was deleted, or it hasn't reached this phone yet." : "It was deleted, here or on another device."} />
      )}
    </DetailScreen>
  );
}

/** A step as it was when it was tapped: it's looked for again before it's changed (`findStep`). */
interface Picked {
  index: number;
  step: string;
  /** What was being written in it. */
  typed?: string;
}
type Open = { kind: "menu" } | { kind: "rename"; typed?: string } | { kind: "delete" } | ({ kind: "step" } & Picked) | ({ kind: "edit" } & Picked) | null;

function Page({ protocol, onDeleting }: { protocol: Protocol; onDeleting: (protocol: Protocol | null) => void }) {
  const { protocols, drafts } = useRepos();
  const { id, title, steps } = protocol;
  const today = todayOf(useClock());
  const { routines, entries, isLoading } = useRoutineModel();
  const { data: oneOffs } = useLive(protocols.oneOffUses(id));
  const lock = usePlanLock();
  const locked = lock !== null;
  const onTop = useIsFocused();
  const usage = useMemo(() => protocolUsage(id, routines, entries, today), [id, routines, entries, today]);
  const routineById = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const [open, setOpen] = useState<Open>(null);
  const closed = () => setOpen(null);
  const [adding, setAdding] = useState(false);
  /** Just made: its steps come next. */
  const [startsEmpty] = useState(steps.length === 0 && !locked);
  const moving = useMovingStep(protocol);

  // Its light: the color of the first running routine that uses it.
  const lit = usage.active.map((e) => routineById.get(e.routineId)?.color).find(Boolean) as Tone | undefined;
  const unusedByAll = usage.active.length + usage.drafts.length + usage.past.length === 0;

  function removeStep({ index, step }: Picked) {
    const at = findStep(steps, index, step);
    if (at < 0) return;
    void act(protocols.removeStep(id, at), () =>
      showMessage("Step removed.", { label: "Undo", onPress: () => void act(protocols.addStep(id, step, at)) }, { key: `step:${id}`, many: (n) => `${n} steps removed.` }),
    );
  }

  function startMoving({ index, step }: Picked) {
    const at = findStep(steps, index, step);
    if (at >= 0) moving.start(at);
  }

  async function remove() {
    onDeleting(protocol);
    if (!(await act(protocols.remove(id), "Protocol deleted."))) return onDeleting(null);
    void act(drafts.clear(stepDraft(id)));
    goBack();
  }

  return (
    <DetailScreen
      title={title}
      heading={
        <View style={styles.heading}>
          <ToneMark tone={lit ?? "stone"} filled={usage.status === "active"} dim={usage.status === "past"} />
          <Label>Protocol</Label>
          {!isLoading && <StatusChip status={usage.status} />}
        </View>
      }
      onMenu={() => setOpen({ kind: "menu" })}
      actions={
        moving.at !== null ? (
          <MoveBar at={moving.at} count={steps.length} locked={locked} onPut={moving.put} onPlace={() => void moving.place()} onCancel={moving.cancel} />
        ) : (
          <AddStep protocolId={id} autoFocus={startsEmpty && steps.length === 0} onFocus={() => setAdding(true)} onBlur={() => setAdding(false)} />
        )
      }
    >
      {onTop && steps.length > 0 && <KeepAwake />}
      <PlanLockNote />
      <View>
        <SectionHeader label="Steps" right={stepsLabel(steps.length)} />
        {moving.order.map((step, i) => (
          <StepRow
            key={`${i}-${step}`}
            index={i}
            step={step}
            mode={moving.at === null ? undefined : i === moving.at ? "moving" : "place"}
            inSight={moving.at !== null ? i === moving.at : adding && i === steps.length - 1}
            disabled={locked}
            onPress={() => (moving.at === null ? setOpen({ kind: "step", index: i, step }) : moving.put(i))}
          />
        ))}
        <Text style={[text.meta, styles.help]}>
          {`A protocol is just a reminder: you follow it yourself. ${steps.length ? "Tap a step to change it; editing" : "Editing"} updates every task that uses it.`}
        </Text>
      </View>

      {!isLoading && (
        <>
          <Uses label="Used by" uses={usage.active} routines={routineById} today={today} />
          <Uses label="In drafts" uses={usage.drafts} routines={routineById} today={today} dim />
          <Uses label="Used before by" uses={usage.past} routines={routineById} today={today} past dim />
          {unusedByAll && <Text style={[text.meta, { color: color.label }]}>{nobodyUsesIt(oneOffs.length)}</Text>}
        </>
      )}

      {open?.kind === "menu" && (
        <Menu
          label="Protocol"
          onClosed={closed}
          items={[
            { label: "Rename", icon: PencilIcon, disabled: locked, note: lock ?? undefined, onPress: () => setOpen({ kind: "rename" }) },
            {
              label: "Delete protocol",
              icon: TrashIcon,
              danger: true,
              disabled: locked || isLoading || usage.status !== "unused",
              note: whyKeepProtocol(usage) ?? undefined,
              onPress: () => setOpen({ kind: "delete" }),
            },
          ]}
        />
      )}
      {open?.kind === "rename" && (
        <WriteSheet
          title
          heading="Rename protocol"
          label="Title"
          value={title}
          typed={open.typed}
          empty="The title can't be empty."
          onSave={(next) => actOk(protocols.rename(id, next))}
          onClosed={closed}
          onKeep={(typed) => setOpen({ kind: "rename", typed })}
        />
      )}
      {open?.kind === "delete" && (
        <Confirm title={`Delete “${title}”?`} body={deleteProtocolWarning(usage.drafts.length, oneOffs.length)} confirm="Delete protocol" onConfirm={() => void remove()} onClosed={closed} />
      )}
      {open?.kind === "step" && (
        <Menu
          label={`Step ${open.index + 1}`}
          onClosed={closed}
          items={[
            { label: "Edit", icon: PencilIcon, disabled: locked, onPress: () => setOpen({ ...open, kind: "edit" }) },
            { label: "Move", icon: SortIcon, disabled: locked || steps.length < 2, onPress: () => startMoving(open) },
            { label: "Remove", icon: TrashIcon, danger: true, disabled: locked, onPress: () => removeStep(open) },
          ]}
        />
      )}
      {open?.kind === "edit" && <EditStep picked={open} protocol={protocol} onClosed={closed} onKeep={(typed) => setOpen({ ...open, typed })} />}
    </DetailScreen>
  );
}

/** Another device may change the step while it's being written: then what was written is added as a new one. */
function EditStep({ picked, protocol, onClosed, onKeep }: { picked: Picked; protocol: Protocol; onClosed: () => void; onKeep: (typed: string) => void }) {
  const { protocols } = useRepos();
  const at = findStep(protocol.steps, picked.index, picked.step);
  const gone = at < 0;
  return (
    <WriteSheet
      heading={`Step ${(gone ? picked.index : at) + 1}`}
      label="Text"
      value={picked.step}
      typed={picked.typed}
      empty="A step can't be empty."
      notice={gone ? "This step was changed or removed on another device. What you wrote can be added as a new one." : undefined}
      submit={gone ? "Add as a new step" : "Save"}
      onSave={(next) => actOk(gone ? protocols.addStep(protocol.id, next) : protocols.editStep(protocol.id, at, next))}
      onClosed={onClosed}
      onKeep={onKeep}
    />
  );
}

/** Steps are read with the hands busy (or wet): the screen stays on while they're there. */
function KeepAwake() {
  useKeepAwake();
  return null;
}

function StatusChip({ status }: { status: ProtocolStatus }) {
  return <Text style={[text.meta, styles.chip, status === "active" ? styles.active : status === "unused" ? styles.unused : styles.past]}>{status}</Text>;
}

const styles = StyleSheet.create({
  heading: { flexDirection: "row", alignItems: "center", gap: 8 },
  chip: { paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: "transparent", borderRadius: radius.chip, overflow: "hidden" },
  active: { backgroundColor: color.white, color: color.bg },
  unused: { borderColor: color.line },
  past: { color: color.label, paddingHorizontal: 0 },
  help: { color: color.label, lineHeight: 18, marginTop: 14 },
});
