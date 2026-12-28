import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inPlaces, placesOf, type RowGroups, type RowPlaces } from "@planner/app";

const STILL_MS = 600;
const DEAF_MS = 350;

/**
 * Keeps the list still under a finger. Ticking a task moves it to Done and the next one slides
 * into its place, where a quick second tap would tick that one. So after a tap the rows stay
 * where they were for a moment, already showing their new state; and when they do move (also
 * because of another device), checks don't listen for an instant.
 *
 * `idOf` must be the same function every time.
 */
export function useSteadyRows<K extends string, R>(groups: RowGroups<K, R>, idOf: (row: R) => string) {
  const [held, setHeld] = useState<RowPlaces<K> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const movedAt = useRef(0);

  const shown = useMemo(() => (held && inPlaces(groups, held, idOf)) || groups, [groups, held, idOf]);
  const places = useMemo(() => placesOf(shown, idOf), [shown, idOf]);
  const signature = JSON.stringify(places);
  useEffect(() => {
    movedAt.current = Date.now();
  }, [signature]);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Asked by a check when it's tapped: false = the rows just moved, ignore it. */
  const tap = useCallback(() => {
    if (Date.now() - movedAt.current < DEAF_MS) return false;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHeld(null), STILL_MS);
    setHeld(places);
    return true;
  }, [places]);

  return { shown, tap };
}
