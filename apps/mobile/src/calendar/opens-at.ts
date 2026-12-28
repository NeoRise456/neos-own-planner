/**
 * Settings → Calendar → "Opens at": the hour a day's hours start on. This phone's own, so it isn't in
 * the database: that one syncs, and signing out empties it. Kept like "reminders were asked about".
 */
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";

const KEY = "calendar-opens-at";
const DEFAULT = 7;

/** Read once, before the calendar first draws, so it never opens on one hour and jumps to another. */
function read(): number {
  try {
    const hour = Number(SecureStore.getItem(KEY) ?? DEFAULT);
    return Number.isInteger(hour) && hour >= 0 && hour < 24 ? hour : DEFAULT;
  } catch (e) {
    console.warn("The hour the calendar opens at couldn't be read", e);
    return DEFAULT;
  }
}

const useStore = create(() => ({ hour: read() }));

export const useOpensAt = () => useStore((s) => s.hour);

/** False: it couldn't be saved, and nothing changed. */
export async function saveOpensAt(hour: number): Promise<boolean> {
  try {
    await SecureStore.setItemAsync(KEY, String(hour));
    useStore.setState({ hour });
    return true;
  } catch (e) {
    console.warn("The hour the calendar opens at couldn't be saved", e);
    return false;
  }
}
