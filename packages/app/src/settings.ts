/**
 * The account-wide settings in force: the time zone and the reminder defaults (core's
 * `settingsFrom`, repository `repos.settings`). They live in the database and sync; only what
 * was set by hand is stored. What's only about one screen (the desktop's "Opens at", its Done
 * and Cancelled lists) stays in each app.
 *
 * Kept in one store, not a `useLive` per screen, because "now" also needs them outside React
 * (`currentClock`). `openRepositories` fills it before the first render and follows every change.
 */
import { useMemo } from "react";
import { create } from "zustand";
import { type OffsetMinutes, type Settings, type StoredSettings, settingsFrom } from "@planner/core";
import { type Repositories, type SqlRunner, runQuery } from "@planner/data";
import type { WatchDb } from "@planner/data/react";

/** Minutes east of UTC, e.g. -300 for UTC−05:00. Read each time: a trip or a clock change moves it. */
export const systemOffset = (): OffsetMinutes => -new Date().getTimezoneOffset();

const useStored = create<{ stored: StoredSettings }>(() => ({ stored: {} }));

/** Reads the settings, then keeps them up to date (a change here, or one that syncs in). */
export async function followSettings(db: WatchDb & SqlRunner, repos: Repositories): Promise<void> {
  const query = repos.settings.stored();
  const show = (rows: readonly StoredSettings[]) => useStored.setState({ stored: rows[0] ?? {} });
  show(await runQuery(db, query));
  db.query<StoredSettings>(query)
    .differentialWatch({ rowComparator: { keyBy: () => "settings", compareBy: (row) => JSON.stringify(row) } })
    .registerListener({
      onStateChange: (state) => {
        if (!state.isLoading && !state.error) show(state.data);
      },
    });
}

/** For actions: the settings at this moment. */
export const currentSettings = (): Settings => settingsFrom(useStored.getState().stored, systemOffset());

/** What was set by hand; a missing field is on its default. */
export const useStoredSettings = (): StoredSettings => useStored((s) => s.stored);

/** For rendering: the settings in force. */
export function useSettings(): Settings {
  const stored = useStoredSettings();
  const system = systemOffset();
  return useMemo(() => settingsFrom(stored, system), [stored, system]);
}

/** "UTC−05:00" */
export function formatOffset(min: OffsetMinutes) {
  const sign = min < 0 ? "−" : "+";
  const a = Math.abs(min);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
