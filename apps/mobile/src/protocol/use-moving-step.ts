/** Taking a step somewhere else in its protocol. Nothing is saved until it's placed: one write, however far it went. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler } from "react-native";
import { type Protocol, moveStep } from "@planner/core";
import { findStep } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { useFocusEffect } from "expo-router";
import { act } from "@/lib/act";

interface Moving {
  step: string;
  /** Where it was when it was picked. */
  index: number;
  to: number;
  /** Placed: it stays where it was put until the saved order arrives. */
  saving?: boolean;
}

export function useMovingStep(protocol: Protocol) {
  const repos = useRepos();
  const { steps } = protocol;
  const [moving, setMoving] = useState<Moving | null>(null);
  // Changed or removed on another device meanwhile: there's nothing to move.
  const from = moving ? findStep(steps, moving.index, moving.step) : -1;
  const to = moving ? Math.min(moving.to, steps.length - 1) : -1;
  const active = from >= 0 && !moving?.saving;

  /** The steps as they'd be. */
  const order = useMemo(() => {
    if (from < 0) return steps;
    const moved = moveStep(protocol, from, to);
    return moved.ok ? moved.value.steps : steps;
  }, [protocol, steps, from, to]);

  useEffect(() => setMoving((m) => (m?.saving ? null : m)), [steps]);

  const cancel = useCallback(() => setMoving(null), []);
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        cancel();
        return true;
      });
      return () => sub.remove();
    }, [active, cancel]),
  );

  async function place() {
    if (!moving || to === from) return cancel();
    setMoving({ ...moving, to, saving: true });
    if (!(await act(repos.protocols.moveStep(protocol.id, from, to)))) cancel();
  }

  return {
    order,
    /** Where the one being moved is now; null when none is. */
    at: active ? to : null,
    start: (index: number) => setMoving({ step: steps[index]!, index, to: index }),
    put: (index: number) => setMoving((m) => m && { ...m, to: Math.max(0, Math.min(index, steps.length - 1)) }),
    place,
    cancel,
  };
}
