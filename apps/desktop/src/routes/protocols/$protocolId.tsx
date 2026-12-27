import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type LocalDate, type ProtocolStatus, type Routine, type RoutineEntry, protocolUsage, todayOf } from "@planner/core";
import { useData, useLive } from "@planner/data/react";
import { cn } from "@/lib/cn";
import { useClock } from "@/lib/clock";
import { act, useProtocolMap, useRoutineModel } from "@/lib/data-hooks";
import { usePageScroll } from "@/lib/page-scroll";
import { usePlanLock } from "@/lib/plan-lock";
import { periodLabel, routinesUsing } from "@/lib/routine-view";
import { type Tone, toneHex } from "@/lib/tones";
import { Chip, Label, Loader, MoreButton, useFold } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { QuickAdd, inputBase } from "@/components/ui/field";
import { CloseIcon, TrashIcon } from "@/components/ui/icons";
import { ToneMark } from "@/components/ui/task-visuals";
import { toast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/app/dialogs";
import { BackToList } from "@/components/app/list-page";
import { PlanLockNote } from "@/components/app/plan-lock";

export const Route = createFileRoute("/protocols/$protocolId")({ component: ProtocolPage });

/**
 * Protocol — screens/40-protocols, on real data. Steps are plain strings: click one to
 * edit it, hover it to remove it (with Undo). Status active / unused / past comes from the
 * routines (@planner/core `protocolUsage`); only an unused one can be deleted.
 * Signed in and not connected it's read-only, with one line why.
 */
function ProtocolPage() {
  const { protocolId } = Route.useParams();
  const { repos } = useData();
  const today = todayOf(useClock());
  const navigate = useNavigate();
  const protocols = useProtocolMap();
  const protocol = protocols.get(protocolId);
  const { routines, entries, isLoading } = useRoutineModel();
  const { data: oneOffs } = useLive(repos ? repos.protocols.oneOffUses(protocolId) : null);
  const [draft, setDraft] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const locked = usePlanLock() !== null;
  const main = usePageScroll(`/protocols/${protocolId}`, protocol !== undefined);
  const usage = useMemo(() => protocolUsage(protocolId, routines, entries, today), [protocolId, routines, entries, today]);
  const routineById = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);

  if (!protocol || !repos) {
    return isLoading ? (
      <main className="flex flex-1 justify-center pt-24">
        <Loader label="Loading the protocol" />
      </main>
    ) : (
      <main className="px-12 pt-11 font-ui text-fg-label">This protocol doesn't exist anymore.</main>
    );
  }

  const half = Math.ceil(protocol.steps.length / 2);
  // Its light: the color of the first running routine that uses it.
  const lit = usage.active.map((e) => routineById.get(e.routineId)?.color).find(Boolean) as Tone | undefined;

  return (
    <main ref={main} className="min-w-0 flex-1 px-12 pt-6 pb-20">
      {/* Wide windows (≥1280): the steps run down two columns, so a whole protocol fits on
          one screen and the right half isn't empty. Narrow windows: one column. */}
      <div className="mx-auto flex max-w-[680px] flex-col min-[1280px]:max-w-[1020px]">
        <BackToList to="/protocols">All protocols</BackToList>
        <div className="flex items-center gap-2">
          <Label>Protocol</Label>
          <Chip className={STATUS_CHIP[usage.status]}>{usage.status}</Chip>
        </div>
        <div className="mt-2.5 flex items-center gap-[18px]">
          <span className="self-start pt-[13px]">
            <ToneMark tone={lit ?? "stone"} filled={usage.status === "active"} dim={usage.status === "past"} size={16} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <TitleInput key={protocol.title} locked={locked} title={protocol.title} onSave={(t) => void act(repos.protocols.rename(protocol.id, t))} />
            {usage.active.length > 0 && <Uses key={`by-${protocolId}`} label="Used by" uses={usage.active} routines={routineById} today={today} />}
            {usage.drafts.length > 0 && <Uses key={`drafts-${protocolId}`} label="In drafts" uses={usage.drafts} routines={routineById} today={today} dim />}
            {usage.past.length > 0 && <Uses key={`past-${protocolId}`} label="Used before by" uses={usage.past} routines={routineById} today={today} past dim />}
            {usage.active.length + usage.drafts.length + usage.past.length === 0 && (
              <span className="font-ui text-[12px] text-fg-label">
                No routine uses it yet{oneOffs.length ? ` · ${oneOffs.length} one-off ${oneOffs.length === 1 ? "task" : "tasks"}` : ""}
              </span>
            )}
          </div>
        </div>

        <PlanLockNote className="mt-6" />

        <div className="mt-[34px] flex items-center justify-between border-b border-ink-line-soft pb-1.5">
          <Label as="h2">Steps</Label>
          <span className="font-ui text-[11px] text-fg-label tabular-nums">{protocol.steps.length} steps</span>
        </div>
        <ol
          className="m-0 list-none p-0 min-[1280px]:grid min-[1280px]:grid-flow-col min-[1280px]:grid-cols-2 min-[1280px]:gap-x-10"
          style={{ gridTemplateRows: `repeat(${half}, auto)` }}
        >
          {protocol.steps.map((s, i) => (
            <li
              key={`${i}-${s}`}
              className="group grid min-h-11 grid-cols-[34px_1fr_28px] items-center gap-2.5 rounded-btn border-b border-ink-line-faint px-1 hover:bg-ink-raised"
            >
              <span className="font-ui text-[11px] text-fg-label tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <StepText locked={locked} text={s} onSave={(t) => void act(repos.protocols.editStep(protocol.id, i, t))} />
              <button
                type="button"
                disabled={locked}
                aria-label={`Remove step ${i + 1}`}
                onClick={() =>
                  void act(repos.protocols.removeStep(protocol.id, i), () =>
                    toast("Step removed.", { action: { label: "Undo", onClick: () => void act(repos.protocols.addStep(protocol.id, s, i)) } }),
                  )
                }
                className={cn(
                  "inline-flex size-7 items-center justify-center rounded-btn text-fg-placeholder opacity-0 transition-opacity duration-[120ms]",
                  !locked && "group-hover:opacity-100 hover:bg-ink-fill hover:text-danger focus-visible:opacity-100",
                )}
              >
                <CloseIcon size={10} />
              </button>
            </li>
          ))}
        </ol>

        <QuickAdd
          disabled={locked}
          className="mt-4 min-[1280px]:max-w-[490px]"
          placeholder="Add a step"
          value={draft}
          onChange={setDraft}
          onSubmit={(v) => void act(repos.protocols.addStep(protocol.id, v))}
        />
        <p className="mt-3 mb-0 font-ui text-[12px] text-fg-label">
          A protocol is just a reminder: you follow it yourself. Click a step to change it; editing updates every task that uses it.
        </p>

        {/* Delete — only unused ones (SYSTEMS.md "Deleting a protocol"). */}
        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-ink-line-soft pt-5">
          {usage.status === "unused" ? (
            <Button size="lg" variant="danger" className="ml-auto" disabled={locked} onClick={() => setDelOpen(true)}>
              <TrashIcon />
              Delete protocol
            </Button>
          ) : (
            <p className="m-0 font-ui text-[12px] text-fg-label">
              {usage.status === "active"
                ? `A running routine uses it, so it can't be deleted. Remove it from ${usage.active.length === 1 ? "that entry" : "those entries"} first.`
                : "Past routines used it, so it's part of their history and can't be deleted. Pick it in an entry any time to use it again."}
            </p>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={delOpen}
        onOpenChange={setDelOpen}
        title={`Delete “${protocol.title}”?`}
        body={deleteWarning(usage.drafts.length, oneOffs.length)}
        confirmLabel="Delete protocol"
        onConfirm={async () => {
          if (!(await act(repos.protocols.remove(protocol.id), "Protocol deleted."))) return;
          navigate({ to: "/protocols" });
        }}
      />
    </main>
  );
}

const STATUS_CHIP: Record<ProtocolStatus, string> = {
  active: "bg-fg-white text-black",
  unused: "border border-ink-line bg-transparent text-fg-secondary",
  past: "text-fg-label",
};

/** The protocol's title, editable in place (Enter or leaving saves, Escape puts it back). */
function TitleInput({ title, locked, onSave }: { title: string; locked: boolean; onSave: (t: string) => void }) {
  const [value, setValue] = useState(title);
  useEffect(() => setValue(title), [title]);
  const save = () => (value.trim() && value.trim() !== title ? onSave(value) : setValue(title));
  return (
    <input
      aria-label="Protocol title"
      title={locked ? undefined : "Click to rename"}
      readOnly={locked}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => blurOn(e, () => setValue(title))}
      className={cn(inputBase, "read -ml-2.5 h-auto border-transparent bg-transparent py-0.5 text-[34px] leading-[38px] font-extrabold tracking-[-.02em] text-fg-white", !locked && "hover:border-ink-line")}
    />
  );
}

/** A step: plain text until clicked, then an input (Enter saves, Escape cancels). */
function StepText({ text, locked, onSave }: { text: string; locked: boolean; onSave: (t: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(text);
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => {
          setValue(text);
          setEditing(true);
        }}
        disabled={locked}
        className="read py-2.5 enabled:cursor-text text-left text-[15px] leading-[21px] text-fg"
      >
        {text}
      </button>
    );
  return (
    <input
      autoFocus
      aria-label="Step"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        setEditing(false);
        if (value.trim() && value.trim() !== text) onSave(value);
      }}
      onKeyDown={(e) =>
        blurOn(e, () => {
          setValue(text);
          setEditing(false);
        })
      }
      className={cn(inputBase, "read my-1.5 h-8 text-[15px]")}
    />
  );
}

function blurOn(e: KeyboardEvent<HTMLInputElement>, cancel: () => void) {
  if (e.key === "Enter") e.currentTarget.blur();
  else if (e.key === "Escape") {
    cancel();
    e.currentTarget.blur();
  }
}

/** How many routines each line names before "+N more". */
const USES_SHOWN = 3;

/**
 * Where it's used: one chip per routine, which opens it. History (`past`) gives the dates
 * instead of the entries: a routine restarted every term keeps its name, and only the
 * dates tell them apart.
 */
function Uses({ label, uses, routines, today, past, dim }: { label: string; uses: RoutineEntry[]; routines: Map<string, Routine>; today: LocalDate; past?: boolean; dim?: boolean }) {
  const users = useMemo(() => routinesUsing(uses, routines, past ? "latest" : "next"), [uses, routines, past]);
  const { shown, hidden, folds, open, setOpen } = useFold(users, USES_SHOWN);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-ui text-[12px] text-fg-label">{label}</span>
      {shown.map(({ routine: r, entries }) => (
        <Link
          key={r.id}
          to="/routines/$routineId"
          params={{ routineId: r.id }}
          title={`${r.title} · ${entries.join(", ")}`}
          className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-btn bg-ink-fill px-2.5 font-ui text-[12px] text-fg no-underline transition-colors duration-[120ms] hover:bg-ink-fill-hover"
        >
          <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: dim ? "#3A3A3A" : toneHex((r.color ?? "stone") as Tone) }} />
          <span className="min-w-0 truncate">
            {r.title} <span className="text-fg-label">· {past ? periodLabel(r, today) : entries.join(", ")}</span>
          </span>
        </Link>
      ))}
      {folds && <MoreButton hidden={hidden} what="routines" onToggle={() => setOpen(!open)} />}
    </div>
  );
}

function deleteWarning(drafts: number, oneOffs: number): string {
  const parts = [
    drafts > 0 && `${drafts} draft ${drafts === 1 ? "entry" : "entries"}`,
    oneOffs > 0 && `${oneOffs} one-off ${oneOffs === 1 ? "task" : "tasks"}`,
  ].filter(Boolean);
  if (parts.length === 0) return "Nothing uses it, so nothing else changes.";
  return `No running or past routine uses it. ${parts.join(" and ")} will just lose it.`;
}
