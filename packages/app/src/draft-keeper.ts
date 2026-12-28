/**
 * Keeps what's being written on this device, so the system closing the app doesn't lose it
 * (docs/MOBILE.md "Forms"). `id` is the place it's written in ("task-form"). To read what was
 * kept: `repos.drafts.get(id)`.
 */
import { useState } from "react";
import type { DraftRepository } from "@planner/data";
import { useRepos } from "@planner/data/react";

export interface DraftKeeper<T> {
  /** Call it on every change. While one is being written only the latest waits, so typing never queues up. */
  keep: (value: T) => Promise<void>;
  /** Saved or discarded: there's nothing to offer. Also wins over a change still being written. */
  drop: () => Promise<void>;
}

export function draftKeeper<T>(drafts: Pick<DraftRepository, "save" | "clear">, id: string): DraftKeeper<T> {
  let next: { value: T } | "nothing" | null = null;
  let running: Promise<void> | null = null;

  async function run() {
    while (next) {
      const now = next;
      next = null;
      try {
        if (now === "nothing") await drafts.clear(id);
        else await drafts.save(id, now.value);
      } catch (e) {
        // It's only the spare copy: what's on the screen is still there.
        console.warn("The draft couldn't be kept", e);
      }
    }
    running = null;
  }
  const put = (what: NonNullable<typeof next>) => {
    next = what;
    return (running ??= run());
  };

  return { keep: (value) => put({ value }), drop: () => put("nothing") };
}

/** The keeper of one place, the same one while the component is there. */
export function useDraftKeeper<T>(id: string): DraftKeeper<T> {
  const { drafts } = useRepos();
  return useState(() => draftKeeper<T>(drafts, id))[0];
}
