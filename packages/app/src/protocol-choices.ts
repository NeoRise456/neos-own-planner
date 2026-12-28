/** Picking a protocol (SYSTEMS.md "Finding and reusing"), the same on the desktop and the phone. */
import { useMemo } from "react";
import { type Protocol, type ProtocolStatus, findProtocols, protocolStatus, sortByProtocolStatus, todayOf } from "@planner/core";
import { useClock } from "./clock";
import { useProtocolMap, useRoutineModel } from "./data-hooks";

export interface ProtocolChoice {
  protocol: Protocol;
  status: ProtocolStatus;
}

const STATUS_LABEL: Record<ProtocolStatus, string> = { active: "Active", unused: "Unused", past: "Past" };

/** "4 steps · Active" */
export const protocolNote = ({ protocol, status }: ProtocolChoice) => `${protocol.steps.length} steps · ${STATUS_LABEL[status]}`;

/** The protocols that match `query` in their title or steps, past ones included, and the chosen one. */
export function useProtocolChoices(value: string, query: string): { rows: ProtocolChoice[]; selected: ProtocolChoice | undefined } {
  const protocolMap = useProtocolMap();
  const { routines, entries } = useRoutineModel();
  const today = todayOf(useClock());

  const all = useMemo(
    () => sortByProtocolStatus([...protocolMap.values()].map((protocol) => ({ protocol, status: protocolStatus(protocol.id, routines, entries, today) }))),
    [protocolMap, routines, entries, today],
  );
  const rows = useMemo(() => {
    if (!query.trim()) return all;
    // While searching: findProtocols' order (title matches first, then steps).
    const rank = new Map(findProtocols([...protocolMap.values()], query).map((p, i) => [p.id, i]));
    return all.filter((r) => rank.has(r.protocol.id)).sort((a, b) => rank.get(a.protocol.id)! - rank.get(b.protocol.id)!);
  }, [all, protocolMap, query]);

  return { rows, selected: all.find((r) => r.protocol.id === value) };
}
