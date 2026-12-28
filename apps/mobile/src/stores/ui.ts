/** What the screens are showing: no data, no rules (the desktop's `stores/ui.ts`). Starts fresh each time. */
import { create } from "zustand";

interface UiState {
  /** Todo: days away from today (0 = today). */
  dayOffset: number;
  /** Todo: only tasks with this tag (null = all). */
  tagFilter: string | null;
  showDone: boolean;
  showCancelled: boolean;
  set: (patch: Partial<Omit<UiState, "set">>) => void;
}

export const useUi = create<UiState>((set) => ({
  dayOffset: 0,
  tagFilter: null,
  showDone: true,
  showCancelled: false,
  set: (patch) => set(patch),
}));
