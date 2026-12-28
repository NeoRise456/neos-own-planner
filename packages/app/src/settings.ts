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

let readOffset = (): OffsetMinutes => -new Date().getTimezoneOffset();

/** Minutes east of UTC, e.g. -300 for UTC−05:00. Read each time: a trip or a clock change moves it. */
export const systemOffset = (): OffsetMinutes => readOffset();

/** For an app whose `Date` can't be asked (the phone's: see `offsetByIntl`). Call it before anything is read. */
export function readOffsetWith(read: () => OffsetMinutes): void {
  readOffset = read;
}

/**
 * The offset by way of `Intl`, which asks the system. Hermes, the phone's JavaScript, reads the zone
 * for `Date` once and React Native never tells it to look again, so after a flight `Date` stays on
 * the old zone until the app is closed. `null` when the answer can't be understood.
 */
export function offsetByIntl(at: Date = new Date(), timeZone?: string): OffsetMinutes | null {
  const said = new Intl.DateTimeFormat("en-US", { timeZoneName: "longOffset", timeZone }).format(at);
  const found = /GMT(?:([+-])(\d{1,2}):?(\d{2})?)?$/.exec(said);
  if (!found) return null;
  const [, sign, hours, minutes] = found;
  const east = Number(hours ?? 0) * 60 + Number(minutes ?? 0);
  return sign === "-" ? -east : east;
}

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

/** The offsets offered: UTC−12:00 … UTC+14:00 in 30-minute steps. */
export const OFFSETS: OffsetMinutes[] = Array.from({ length: (14 + 12) * 2 + 1 }, (_, i) => -12 * 60 + i * 30);

/** Finds an offset however it's typed: "-5", "−05:00", "utc+5:30", "+530". Without a sign, both. */
export function matchesOffset(typed: string, offset: OffsetMinutes): boolean {
  const plain = (s: string) => s.toLowerCase().replace(/utc|gmt|[\s:]/g, "").replace(/[−–]/g, "-");
  const query = plain(typed);
  const full = plain(formatOffset(offset)); // "-0500"
  const short = full.replace(/^([+-])0/, "$1"); // "-500"
  return [full, short, full.slice(1), short.slice(1)].some((form) => form.startsWith(query));
}
