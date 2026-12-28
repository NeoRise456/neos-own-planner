/** What the screens are showing: no data, no rules (the desktop's `stores/ui.ts`). Starts fresh each time. */
import type { LocalDate } from "@planner/core";
import { create } from "zustand";

interface UiState {
  /** Todo: the day it's on; null = today, whichever that is. A date, so midnight doesn't move it. */
  day: LocalDate | null;
  /** Todo: only tasks with this tag (null = all). */
  tagFilter: string | null;
  showDone: boolean;
  showCancelled: boolean;
  /** The task just added here: Todo brings it into view and lights it up. */
  added: string | null;
  set: (patch: Partial<Omit<UiState, "set">>) => void;
}

export const useUi = create<UiState>((set) => ({
  day: null,
  tagFilter: null,
  showDone: true,
  showCancelled: false,
  added: null,
  set: (patch) => set(patch),
}));
