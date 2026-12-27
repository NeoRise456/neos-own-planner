/**
 * Settings repository (phase 7): the time zone and the reminder defaults, in one synced
 * row with the same id on every device. Only what was set by hand is stored (core's
 * `editSettings`); `settingsFrom` fills the rest with defaults.
 */
import { type Result, type SettingsChanges, type StoredSettings, editSettings } from "@planner/core";
import type { Db, LiveQuery } from "./db";
import { DataError } from "./errors";
import { changedColumns, settingsColumns, settingsFromRow } from "./rows";
import { insertRow, updateRow } from "./sql";
import type { RepoDeps } from "./tasks";

/** The one settings row's id, the same on every device and in every account. */
export const SETTINGS_ID = "settings";

export type SettingsRepository = ReturnType<typeof settingsRepository>;

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new DataError("invalid", result.errors);
  return result.value;
}

export function settingsRepository(db: Db, deps: RepoDeps) {
  return {
    /** What was set by hand (one item, `{}` while nothing was). Pass it to core's `settingsFrom`. */
    stored: (): LiveQuery<StoredSettings> => ({
      sql: "SELECT * FROM settings WHERE id = ?",
      parameters: [SETTINGS_ID],
      mapper: settingsFromRow,
    }),

    /** Change some settings; `null` puts one back to its default. The first change creates the row. */
    edit: (changes: SettingsChanges): Promise<StoredSettings> =>
      db.writeTransaction(async (tx) => {
        const row = await tx.getOptional("SELECT * FROM settings WHERE id = ?", [SETTINGS_ID]);
        const before = settingsFromRow(row);
        const after = unwrap(editSettings(before, changes));
        if (!row) {
          // Only the fields set: a first write never carries defaults (core's resolveSettingsUpload).
          const set = Object.fromEntries(Object.entries(settingsColumns(after)).filter(([, v]) => v !== null));
          await insertRow(tx, "settings", SETTINGS_ID, { ...set, updated_at: deps.nowUtc() });
        } else {
          const changed = changedColumns(settingsColumns(before), settingsColumns(after));
          if (Object.keys(changed).length > 0) await updateRow(tx, "settings", SETTINGS_ID, { ...changed, updated_at: deps.nowUtc() });
        }
        return after;
      }),
  };
}
