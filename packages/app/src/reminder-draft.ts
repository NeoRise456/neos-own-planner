/**
 * A reminder's control while it's being set (DESIGN.md "Reminder field"): a list of leads, and
 * with "Custom…" a number and its unit. Both apps draw it; what it means is here. What's a valid
 * lead is @planner/core's to say, when it's saved.
 */
import { useEffect, useState } from "react";
import type { ReminderKind, ReminderSetting } from "@planner/core";
import { leadLabel } from "./reminder-view";

/** The offered leads, in minutes. Anything else is "Custom…". */
export const TASK_LEADS = [0, 5, 15, 30, 60, 1440];
export const SETTINGS_LEADS = [0, 5, 10, 15, 30, 60, 1440];
export const LEAD_UNITS = [
  { minutes: 1, label: "min before" },
  { minutes: 60, label: "hours before" },
  { minutes: 1440, label: "days before" },
];

/** The control as it stands: "default", "off", a lead in minutes, or "custom" with a number and its unit. */
export interface ReminderDraft {
  choice: string;
  amount: string;
  unit: number;
}

function customOf(minutes: number): Pick<ReminderDraft, "amount" | "unit"> {
  const unit = minutes === 0 ? 1 : [1440, 60, 1].find((u) => minutes % u === 0)!;
  return { amount: String(minutes / unit), unit };
}

export function reminderDraft(setting: ReminderSetting | undefined, leads = TASK_LEADS): ReminderDraft {
  if (setting === undefined) return { choice: "default", amount: "", unit: 1 };
  if (setting === "off") return { choice: "off", amount: "", unit: 1 };
  return leads.includes(setting) ? { choice: String(setting), amount: "", unit: 1 } : { choice: "custom", ...customOf(setting) };
}

/** The setting the control stands for, or what's missing. */
export function readReminder(d: ReminderDraft): { setting: ReminderSetting | undefined } | { error: string } {
  if (d.choice === "default") return { setting: undefined };
  if (d.choice === "off") return { setting: "off" };
  if (d.choice !== "custom") return { setting: Number(d.choice) };
  return d.amount === "" ? { error: "How long before? Type a number." } : { setting: Number(d.amount) * d.unit };
}

/** What the list offers. `fallback` = the default from Settings: adds Default and Off. */
export function leadOptions(leads: number[], moment: ReminderKind, fallback?: number): { value: string; label: string }[] {
  return [
    ...(fallback !== undefined
      ? [
          { value: "default", label: `Default (${leadLabel(fallback, moment)})` },
          { value: "off", label: "Off" },
        ]
      : []),
    ...leads.map((m) => ({ value: String(m), label: m === 0 ? `At the ${moment}` : leadLabel(m, moment) })),
    { value: "custom", label: "Custom…" },
  ];
}

/** Picking from the list. "Custom…" starts from what was picked, so it never means something new until it's typed. */
export function pickLead(draft: ReminderDraft, choice: string, fallback = 10): ReminderDraft {
  if (choice !== "custom" || draft.choice === "custom") return { ...draft, choice };
  const now = readReminder(draft);
  return { choice, ...customOf("setting" in now && typeof now.setting === "number" ? now.setting : fallback) };
}

/** Typing the custom number: digits only. */
export const typeLead = (draft: ReminderDraft, text: string): ReminderDraft => ({ ...draft, amount: text.replace(/\D/g, "") });

/**
 * A default in Settings: it saves itself, a custom one when it's `done` (Enter, or leaving it).
 * `onSave` resolves false when it was refused: the control goes back to what's saved.
 */
export function useLeadSetting(value: number, onSave: (minutes: number) => Promise<boolean>) {
  const [draft, setDraft] = useState(() => reminderDraft(value, SETTINGS_LEADS));
  const [error, setError] = useState<string>();
  const reset = () => setDraft(reminderDraft(value, SETTINGS_LEADS));
  useEffect(() => {
    setDraft(reminderDraft(value, SETTINGS_LEADS));
    setError(undefined);
  }, [value]);

  async function done(d: ReminderDraft) {
    const read = readReminder(d);
    if ("error" in read) return setError(read.error);
    setError(undefined);
    if (read.setting === value || !(await onSave(read.setting as number))) reset();
  }

  function change(d: ReminderDraft) {
    setDraft(d);
    if (d.choice !== "custom") void done(d);
  }

  return { draft, error, change, done };
}
