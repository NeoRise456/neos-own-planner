/**
 * UI state (PLAN.md §8: Zustand for "selected day, current view, open panels").
 * Only what the screen is showing — no data, no rules.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface UiState {
  /** Todo: days away from today (0 = today). */
  todoDayOffset: number;
  /** Todo and Calendar: task open in the side panel. */
  openTaskId: string | null;
  /** Todo: only tasks with this tag (null = all). */
  todoTagFilter: string | null;
  showDone: boolean;
  showCancelled: boolean;
  /** Calendar: weeks away from this week, and the view. */
  calWeekOffset: number;
  calView: "week" | "month";
  /** Calendar: only tasks with this tag (null = all). */
  calTagFilter: string | null;
  /** Routines: years of ended routines opened or folded by hand (the latest one starts open). */
  endedYears: Record<string, boolean>;
  /** Settings: the hour the week grid opens scrolled to (0–23). */
  calStartHour: number;

  set: (patch: Partial<Omit<UiState, "set">>) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      todoDayOffset: 0,
      openTaskId: null,
      todoTagFilter: null,
      showDone: true,
      showCancelled: true,
      calWeekOffset: 0,
      calView: "week",
      calTagFilter: null,
      endedYears: {},
      calStartHour: 7,
      set: (patch) => set(patch),
    }),
    {
      // Only what's about this screen; the time zone and reminders are in the database (lib/settings.ts).
      // What's on screen now (day, week, open panel, filters) starts fresh.
      name: "planner.settings",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ showDone: s.showDone, showCancelled: s.showCancelled, calStartHour: s.calStartHour }),
    },
  ),
);

/** "UTC−05:00" */
export function formatOffset(min: number) {
  const sign = min < 0 ? "−" : "+";
  const a = Math.abs(min);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
