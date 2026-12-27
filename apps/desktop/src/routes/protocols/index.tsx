import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type Protocol, type ProtocolStatus, type ProtocolUsage, type Routine, protocolUsage, sortByProtocolStatus, todayOf } from "@planner/core";
import { useData, useLive } from "@planner/data/react";
import { useClock } from "@/lib/clock";
import { useRoutineModel } from "@/lib/data-hooks";
import { usePageScroll } from "@/lib/page-scroll";
import { usePlanLock } from "@/lib/plan-lock";
import { routinesUsing } from "@/lib/routine-view";
import { type Tone, toneHex } from "@/lib/tones";
import { Button } from "@/components/ui/button";
import { EmptyState, Loader } from "@/components/ui/bits";
import { PlusIcon } from "@/components/ui/icons";
import { NewProtocolDialog } from "@/components/app/dialogs";
import { CardGrid, CardGroup, ListCard, ListHeading } from "@/components/app/list-page";
import { PlanLockNote } from "@/components/app/plan-lock";

export const Route = createFileRoute("/protocols/")({ component: ProtocolsIndex });

const GROUPS: { status: ProtocolStatus; label: string }[] = [
  { status: "active", label: "Active" },
  { status: "unused", label: "Unused" },
  { status: "past", label: "Past" },
];

/** Every protocol as a card: active, then unused, then past (core's order; by title inside each). */
function ProtocolsIndex() {
  const { repos, unavailable } = useData();
  const today = todayOf(useClock());
  const all = useLive(repos ? repos.protocols.all() : null);
  const model = useRoutineModel();
  const { routines, entries } = model;
  const isLoading = all.isLoading || model.isLoading;
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const locked = usePlanLock() !== null;
  const main = usePageScroll("/protocols", !isLoading, { remember: true });
  const routineById = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const items = useMemo(() => {
    const usage = new Map(all.data.map((p) => [p.id, protocolUsage(p.id, routines, entries, today)]));
    return sortByProtocolStatus(all.data.map((protocol) => ({ protocol, status: usage.get(protocol.id)!.status }))).map(({ protocol, status }) => ({
      protocol: protocol as Protocol,
      status,
      usage: usage.get(protocol.id)!,
    }));
  }, [all.data, routines, entries, today]);

  if (!repos) return <EmptyState className="flex-1 pt-24" glyph="Pr" title="Nothing can be saved here" body={unavailable} />;
  if (isLoading)
    return (
      <main className="flex flex-1 justify-center pt-24">
        <Loader label="Loading protocols" />
      </main>
    );

  const dialog = (
    <NewProtocolDialog open={creating} onOpenChange={setCreating} onCreated={(id) => navigate({ to: "/protocols/$protocolId", params: { protocolId: id } })} />
  );
  if (items.length === 0)
    return (
      <main className="min-w-0 flex-1 px-12 pt-11">
        <EmptyState
          className="pt-20"
          glyph="Pr"
          title="No protocols yet"
          body="A protocol is a list of steps for doing something, like a shower or a gym warm-up. Tasks and routine entries can use one."
          actions={
            <Button variant="primary" size="lg" disabled={locked} onClick={() => setCreating(true)}>
              <PlusIcon />
              New protocol
            </Button>
          }
        />
        <PlanLockNote className="mx-auto w-fit" />
        {dialog}
      </main>
    );

  const groups = GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.status === g.status) })).filter((g) => g.items.length > 0);
  return (
    <main ref={main} className="min-w-0 flex-1 px-12 pt-11 pb-20">
      <div className="mx-auto max-w-[1020px]">
        <ListHeading
          title="Protocols"
          summary={groups.map((g) => `${g.items.length} ${g.status}`).join(" · ")}
          action="New protocol"
          onAction={() => setCreating(true)}
        />
        {groups.map((g) => (
          <CardGroup key={g.status} label={g.label} order="A to Z">
            <CardGrid>
              {g.items.map(({ protocol, usage }) => (
                <ProtocolCard key={protocol.id} protocol={protocol} usage={usage} routines={routineById} />
              ))}
            </CardGrid>
          </CardGroup>
        ))}
      </div>
      {dialog}
    </main>
  );
}

const stepsLabel = (n: number) => (n === 0 ? "No steps yet" : `${n} ${n === 1 ? "step" : "steps"}`);

/** Its first steps (what it is) and the routines that use it, or used it. */
function ProtocolCard({ protocol, usage, routines }: { protocol: Protocol; usage: ProtocolUsage; routines: Map<string, Routine> }) {
  const past = usage.status === "past";
  const uses = usage.status === "active" ? usage.active : past ? usage.past : usage.drafts;
  // One per name (a restarted routine keeps its own), and only the first two: its page has them all.
  const users = routinesUsing(uses, routines, past ? "latest" : "next")
    .map((u) => u.routine)
    .filter((r, i, all) => all.findIndex((x) => x.title === r.title) === i);
  const shown = users.slice(0, 2);
  const names = shown.map((r) => r.title).join(", ");
  const more = users.length > shown.length && <span className="shrink-0">{`+${users.length - shown.length} more`}</span>;

  if (past)
    return (
      <ListCard quiet to="/protocols/$protocolId" params={{ protocolId: protocol.id }}>
        <span className="flex min-w-0 items-baseline gap-3">
          <span className="read min-w-0 flex-1 truncate text-[15px] leading-5 font-bold text-fg" title={protocol.title}>
            {protocol.title}
          </span>
          <span className="shrink-0 font-ui text-[11px] text-fg-label tabular-nums">{stepsLabel(protocol.steps.length)}</span>
        </span>
        <span className="flex min-w-0 gap-2 font-ui text-[11px] leading-[14px] text-fg-label" title={names}>
          <span className="truncate">{`Used before by ${names}`}</span>
          {more}
        </span>
      </ListCard>
    );

  return (
    <ListCard to="/protocols/$protocolId" params={{ protocolId: protocol.id }}>
      <span className="flex min-w-0 items-baseline gap-3">
        <span className="read min-w-0 flex-1 truncate text-[18px] leading-6 font-extrabold tracking-[-.01em] text-fg-white" title={protocol.title}>
          {protocol.title}
        </span>
        <span className="shrink-0 font-ui text-[11px] text-fg-label tabular-nums">{stepsLabel(protocol.steps.length)}</span>
      </span>
      {protocol.steps.length > 0 && (
        <span className="flex flex-col gap-1">
          {protocol.steps.slice(0, 3).map((s, i) => (
            <span key={i} className="flex min-w-0 gap-2.5">
              <span className="font-ui text-[11px] leading-5 text-fg-label tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <span className="read min-w-0 truncate text-[14px] leading-5 text-fg-secondary">{s}</span>
            </span>
          ))}
        </span>
      )}
      <span className="mt-auto flex min-w-0 items-center gap-2 font-ui text-[11px] leading-[14px] text-fg-label" title={names}>
        {usage.status === "active" &&
          shown.map((r) => <span key={r.id} aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: toneHex((r.color ?? "stone") as Tone) }} />)}
        <span className="truncate">{users.length === 0 ? "No routine uses it yet" : usage.status === "active" ? names : `In a draft: ${names}`}</span>
        {more}
      </span>
    </ListCard>
  );
}
