/**
 * "Open when the computer starts" (Settings → Startup). Windows keeps the on/off (its
 * startup list), so it's always read from there, never from our settings.
 *
 * It only exists with an account: its point is receiving reminders, and those need one
 * (decided 2026-12-26). Signing out turns it off (`turnOffStartup`).
 * A dev build would register itself (an .exe that needs the dev server), so it's locked there.
 */
import { useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";

/** Why the switch is locked here, or null when it works. */
export const startupLocked: string | null = !isTauri()
  ? "Only in the desktop app."
  : import.meta.env.DEV
    ? "Only in the installed app: this dev build can't start on its own."
    : null;

export interface Startup {
  /** null while Windows is being asked. */
  on: boolean | null;
  /** The last change was refused by Windows. */
  failed: boolean;
  change: (next: boolean) => Promise<void>;
}

export function useStartup(): Startup {
  const [on, setOn] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    isEnabled()
      .then(setOn)
      .catch(() => setOn(false));
  }, []);

  async function change(next: boolean) {
    setFailed(false);
    try {
      await (next ? enable() : disable());
      setOn(await isEnabled());
    } catch {
      setFailed(true);
    }
  }
  return { on, failed, change };
}

/** After signing out. Does nothing when it's already off, or in a dev build. */
export async function turnOffStartup(): Promise<void> {
  if (startupLocked) return;
  if (await isEnabled()) await disable();
}
