/** Every protocol as a card: active, then unused, then past (the desktop's `routes/protocols/index.tsx`). */
import { useMemo } from "react";
import { todayOf } from "@planner/core";
import { groupProtocols, protocolsSummary, useClock, useRoutineModel } from "@planner/app";
import { useData, useLive } from "@planner/data/react";
import { nav } from "@/lib/nav";
import { ProtocolCard } from "@/protocol/protocol-card";
import { EmptyState, Loader } from "@/ui/bits";
import { CardGroup, ListScreen } from "@/ui/list-page";

export default function Protocols() {
  const { repos, unavailable } = useData();
  const today = todayOf(useClock());
  const all = useLive(repos ? repos.protocols.all() : null);
  const { routines, entries, isLoading } = useRoutineModel();
  const routineById = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const groups = useMemo(() => groupProtocols(all.data, routines, entries, today), [all.data, routines, entries, today]);
  const loading = all.isLoading || isLoading;

  return (
    <ListScreen title="Protocols" summary={loading ? undefined : protocolsSummary(groups)} action="New protocol" onAction={nav.newProtocol}>
      {!repos ? (
        <EmptyState glyph="Pr" title="Nothing can be saved here" body={unavailable} />
      ) : all.error ? (
        <EmptyState glyph="Db" title="The protocols couldn't be read" body={all.error.message} />
      ) : loading ? (
        <Loader label="Loading protocols" />
      ) : groups.length === 0 ? (
        <EmptyState
          glyph="Pr"
          title="No protocols yet"
          body="A protocol is a list of steps for doing something, like a shower or a gym warm-up. Tasks and routine entries can use one."
        />
      ) : (
        groups.map((g) => (
          <CardGroup key={g.status} label={g.label} order="A to Z">
            {g.items.map(({ protocol, usage }) => (
              <ProtocolCard key={protocol.id} protocol={protocol} usage={usage} routines={routineById} />
            ))}
          </CardGroup>
        ))
      )}
    </ListScreen>
  );
}
