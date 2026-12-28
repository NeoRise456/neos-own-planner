/** How protocols read on their pages (DESIGN.md "Routine and protocol lists"). Status, usage and what may be deleted are @planner/core's. */
import { type LocalDate, type Protocol, type ProtocolStatus, type ProtocolUsage, type Routine, type RoutineEntry, protocolUsage, sortByProtocolStatus } from "@planner/core";
import { routinesUsing } from "./routine-view";

/** "01" */
export const stepNumber = (index: number) => String(index + 1).padStart(2, "0");

export const stepsLabel = (n: number) => (n === 0 ? "No steps yet" : `${n} ${n === 1 ? "step" : "steps"}`);

export interface ProtocolGroup {
  status: ProtocolStatus;
  label: string;
  items: { protocol: Protocol; usage: ProtocolUsage }[];
}

const GROUPS: { status: ProtocolStatus; label: string }[] = [
  { status: "active", label: "Active" },
  { status: "unused", label: "Unused" },
  { status: "past", label: "Past" },
];

/** The Protocols page: active, then unused, then past, by title inside each. Only the groups that have any. */
export function groupProtocols(protocols: Protocol[], routines: Routine[], entries: RoutineEntry[], today: LocalDate): ProtocolGroup[] {
  const usage = new Map(protocols.map((p) => [p.id, protocolUsage(p.id, routines, entries, today)]));
  const sorted = sortByProtocolStatus(protocols.map((protocol) => ({ protocol, status: usage.get(protocol.id)!.status })));
  return GROUPS.map((group) => ({
    ...group,
    items: sorted.filter((i) => i.status === group.status).map(({ protocol }) => ({ protocol, usage: usage.get(protocol.id)! })),
  })).filter((group) => group.items.length > 0);
}

/** "3 active · 1 unused" */
export const protocolsSummary = (groups: ProtocolGroup[]) => groups.map((g) => `${g.items.length} ${g.status}`).join(" · ");

export interface ProtocolCardUses {
  /** The first two routines that use it, or used it. */
  shown: Routine[];
  /** What the card says about them, without `more`. */
  line: string;
  /** "+2 more" */
  more?: string;
}

/** Who uses it, on its card. One per name: a restarted routine keeps its own. Its page has them all. */
export function protocolCardUses(usage: ProtocolUsage, routines: Map<string, Routine>): ProtocolCardUses {
  const past = usage.status === "past";
  const uses = usage.status === "active" ? usage.active : past ? usage.past : usage.drafts;
  const users = routinesUsing(uses, routines, past ? "latest" : "next")
    .map((u) => u.routine)
    .filter((r, i, all) => all.findIndex((x) => x.title === r.title) === i);
  const shown = users.slice(0, 2);
  const names = shown.map((r) => r.title).join(", ");
  const line = past ? `Used before by ${names}` : users.length === 0 ? "No routine uses it yet" : usage.status === "active" ? names : `In a draft: ${names}`;
  return { shown, line, more: users.length > shown.length ? `+${users.length - shown.length} more` : undefined };
}

/** Under the title of one no routine uses, not even a draft. */
export const nobodyUsesIt = (oneOffs: number) => `No routine uses it yet${oneOffs ? ` · ${oneOffs} one-off ${oneOffs === 1 ? "task" : "tasks"}` : ""}`;

/** Why it can't be deleted; null when it can. */
export function whyKeepProtocol(usage: ProtocolUsage): string | null {
  if (usage.status === "unused") return null;
  return usage.status === "active"
    ? `A running routine uses it, so it can't be deleted. Remove it from ${usage.active.length === 1 ? "that entry" : "those entries"} first.`
    : "Past routines used it, so it's part of their history and can't be deleted. Pick it in an entry any time to use it again.";
}

/** Before deleting an unused one: what loses it. */
export function deleteProtocolWarning(drafts: number, oneOffs: number): string {
  const parts = [drafts > 0 && `${drafts} draft ${drafts === 1 ? "entry" : "entries"}`, oneOffs > 0 && `${oneOffs} one-off ${oneOffs === 1 ? "task" : "tasks"}`].filter(Boolean);
  if (parts.length === 0) return "Nothing uses it, so nothing else changes.";
  return `No running or past routine uses it. ${parts.join(" and ")} will just lose it.`;
}

/**
 * Where a step is now. A step is only its text, so what was opened as "step 4" is looked for again before
 * it's changed: another device may have moved it. The nearest with that text, or -1 when there's none.
 */
export function findStep(steps: string[], index: number, step: string): number {
  let found = -1;
  steps.forEach((s, i) => {
    if (s === step && (found < 0 || Math.abs(i - index) < Math.abs(found - index))) found = i;
  });
  return found;
}
