/**
 * How long before a moment to remind (TASK.md "Reminders"): a dropdown, and with "Custom…"
 * a number and its unit under it. In the task form, the routine entry form (`ReminderField`,
 * with Default and Off) and Settings (`LeadSetting`, the defaults themselves).
 * What's a valid lead is @planner/core's to say, when it's saved.
 */
import { useEffect, useRef, useState } from "react";
import type { ReminderSetting } from "@planner/core";
import { cn } from "@/lib/cn";
import { type ReminderMoment, leadLabel } from "@/lib/reminder-view";
import { Field, Input, Select } from "@/components/ui/field";

/** The offered leads, in minutes. Anything else is "Custom…". */
const TASK_LEADS = [0, 5, 15, 30, 60, 1440];
const SETTINGS_LEADS = [0, 5, 10, 15, 30, 60, 1440];
const UNITS = [
  { minutes: 1, label: "min" },
  { minutes: 60, label: "hours" },
  { minutes: 1440, label: "days" },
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

function LeadControl({
  draft,
  onChange,
  onCustomDone,
  leads,
  moment,
  fallback,
  ...a
}: {
  draft: ReminderDraft;
  onChange: (d: ReminderDraft) => void;
  /** Enter in the custom number, or leaving it. */
  onCustomDone?: () => void;
  leads: number[];
  moment: ReminderMoment;
  /** The default from Settings: shows Default and Off. Not given: only leads. */
  fallback?: number;
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const custom = draft.choice === "custom";
  const group = useRef<HTMLDivElement>(null);

  function pick(choice: string) {
    if (choice !== "custom") return onChange({ ...draft, choice });
    // Starts from what was picked, so "Custom…" never means something new until it's typed.
    const now = readReminder(draft);
    const minutes = "setting" in now && typeof now.setting === "number" ? now.setting : (fallback ?? 10);
    onChange({ choice, ...customOf(minutes) });
  }

  return (
    <>
      <Select {...a} value={draft.choice} onChange={(e) => pick(e.target.value)}>
        {fallback !== undefined && <option value="default">{`Default (${leadLabel(fallback, moment)})`}</option>}
        {fallback !== undefined && <option value="off">Off</option>}
        {leads.map((m) => (
          <option key={m} value={m}>
            {m === 0 ? `At the ${moment}` : leadLabel(m, moment)}
          </option>
        ))}
        <option value="custom">Custom…</option>
      </Select>
      {custom && (
        <div
          ref={group}
          className="grid grid-cols-[64px_minmax(0,1fr)] gap-2"
          onBlur={(e) => {
            // Going from the number to its unit isn't leaving.
            if (!group.current?.contains(e.relatedTarget)) onCustomDone?.();
          }}
        >
          <Input
            aria-label={`How long before the ${moment}`}
            aria-invalid={a["aria-invalid"]}
            inputMode="numeric"
            maxLength={5}
            className="text-center"
            value={draft.amount}
            onChange={(e) => onChange({ ...draft, amount: e.target.value.replace(/\D/g, "") })}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !onCustomDone) return;
              e.preventDefault();
              onCustomDone();
            }}
          />
          <Select aria-label="Unit" value={draft.unit} onChange={(e) => onChange({ ...draft, unit: Number(e.target.value) })}>
            {UNITS.map((u) => (
              <option key={u.minutes} value={u.minutes}>
                {`${u.label} before`}
              </option>
            ))}
          </Select>
        </div>
      )}
    </>
  );
}

/** A task's or an entry's own reminder. */
export function ReminderField({
  moment,
  label = "Reminder",
  value,
  onChange,
  fallback,
  error,
}: {
  moment: ReminderMoment;
  label?: string;
  value: ReminderDraft;
  onChange: (d: ReminderDraft) => void;
  /** The default from Settings, in minutes. */
  fallback: number;
  error?: string;
}) {
  return (
    <Field label={label} error={error}>
      {(a) => <LeadControl {...a} draft={value} onChange={onChange} leads={TASK_LEADS} moment={moment} fallback={fallback} />}
    </Field>
  );
}

/** Instead of the fields when there's no account: the server sends the reminders. */
export function RemindersNeedAccount({ className }: { className?: string }) {
  return <p className={cn("m-0 font-ui text-[11px] text-fg-label", className)}>Reminders come with an account.</p>;
}

/** A default in Settings: saves itself, a custom one on Enter or when you leave it. */
export function LeadSetting({
  moment,
  label,
  value,
  onSave,
}: {
  moment: ReminderMoment;
  label: string;
  value: number;
  /** False when it was refused: the control goes back to what's saved. */
  onSave: (minutes: number) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(() => reminderDraft(value, SETTINGS_LEADS));
  const [error, setError] = useState<string>();
  useEffect(() => {
    setDraft(reminderDraft(value, SETTINGS_LEADS));
    setError(undefined);
  }, [value]);

  async function save(d: ReminderDraft) {
    const read = readReminder(d);
    if ("error" in read) return setError(read.error);
    setError(undefined);
    if (read.setting === value) return setDraft(reminderDraft(value, SETTINGS_LEADS));
    if (!(await onSave(read.setting as number))) setDraft(reminderDraft(value, SETTINGS_LEADS));
  }

  return (
    <Field label={label} error={error}>
      {(a) => (
        <LeadControl
          {...a}
          draft={draft}
          onChange={(d) => {
            setDraft(d);
            if (d.choice !== "custom") void save(d);
          }}
          onCustomDone={() => void save(draft)}
          leads={SETTINGS_LEADS}
          moment={moment}
        />
      )}
    </Field>
  );
}
