/**
 * How long before a moment to remind (TASK.md "Reminders"): a dropdown, and with "Custom…"
 * a number and its unit under it. In the task form, the routine entry form (`ReminderField`,
 * with Default and Off) and Settings (`LeadSetting`, the defaults themselves).
 * What the control means is @planner/app's (`reminder-draft.ts`).
 */
import { useRef } from "react";
import type { ReminderKind } from "@planner/core";
import { cn } from "@/lib/cn";
import { LEAD_UNITS, type ReminderDraft, SETTINGS_LEADS, TASK_LEADS, leadOptions, pickLead, typeLead, useLeadSetting } from "@planner/app";
import { Field, Input, Select } from "@/components/ui/field";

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
  moment: ReminderKind;
  /** The default from Settings: shows Default and Off. Not given: only leads. */
  fallback?: number;
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const custom = draft.choice === "custom";
  const group = useRef<HTMLDivElement>(null);

  return (
    <>
      <Select {...a} value={draft.choice} onChange={(e) => onChange(pickLead(draft, e.target.value, fallback))}>
        {leadOptions(leads, moment, fallback).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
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
            onChange={(e) => onChange(typeLead(draft, e.target.value))}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !onCustomDone) return;
              e.preventDefault();
              onCustomDone();
            }}
          />
          <Select aria-label="Unit" value={draft.unit} onChange={(e) => onChange({ ...draft, unit: Number(e.target.value) })}>
            {LEAD_UNITS.map((u) => (
              <option key={u.minutes} value={u.minutes}>
                {u.label}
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
  moment: ReminderKind;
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
  moment: ReminderKind;
  label: string;
  value: number;
  /** False when it was refused: the control goes back to what's saved. */
  onSave: (minutes: number) => Promise<boolean>;
}) {
  const { draft, error, change, done } = useLeadSetting(value, onSave);
  return (
    <Field label={label} error={error}>
      {(a) => (
        <LeadControl
          {...a}
          draft={draft}
          onChange={change}
          onCustomDone={() => void done(draft)}
          leads={SETTINGS_LEADS}
          moment={moment}
        />
      )}
    </Field>
  );
}
