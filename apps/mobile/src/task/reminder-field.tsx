/**
 * How long before a moment to remind (DESIGN.md "Reminder field"): a list of leads, and with
 * "Custom…" a number and its unit under it. `ReminderField` is a task's own (with Default and
 * Off); `LeadSetting` is a default in Settings. What the control means is @planner/app's.
 */
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ReminderKind } from "@planner/core";
import { LEAD_UNITS, type ReminderDraft, SETTINGS_LEADS, TASK_LEADS, leadOptions, pickLead, typeLead, useLeadSetting } from "@planner/app";
import { color, text } from "@/theme";
import { Input } from "@/ui/field";
import { Select } from "@/ui/select";

const UNITS = LEAD_UNITS.map((u) => ({ value: u.minutes, label: u.label }));

interface LeadProps {
  moment: ReminderKind;
  label: string;
  error?: string;
}

function LeadControl({
  draft,
  onChange,
  onCustomDone,
  leads,
  moment,
  fallback,
  label,
  error,
}: LeadProps & {
  draft: ReminderDraft;
  onChange: (d: ReminderDraft) => void;
  /** The custom number was entered or left. */
  onCustomDone?: (d: ReminderDraft) => void;
  leads: number[];
  /** The default from Settings: shows Default and Off. Not given: only leads. */
  fallback?: number;
}) {
  const custom = draft.choice === "custom";
  /** Going from the number to its unit isn't leaving. */
  const choosingUnit = useRef(false);
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  });

  return (
    <View style={styles.control}>
      <Select
        label={label}
        error={custom ? undefined : error}
        value={draft.choice}
        options={leadOptions(leads, moment, fallback)}
        onPick={(choice) => onChange(pickLead(draft, choice, fallback))}
      />
      {custom && (
        <View>
          <View style={styles.custom}>
            <View style={styles.amount}>
              <Input
                label="How long"
                value={draft.amount}
                onChangeText={(t) => onChange(typeLead(draft, t))}
                onBlur={() => {
                  if (!choosingUnit.current) onCustomDone?.(latest.current);
                }}
                keyboardType="number-pad"
                returnKeyType="done"
                maxLength={5}
                selectTextOnFocus
              />
            </View>
            <View style={styles.unit}>
              <Select
                label="Unit"
                value={draft.unit}
                options={UNITS}
                onPick={(unit) => onChange({ ...draft, unit })}
                onOpen={() => {
                  choosingUnit.current = true;
                }}
                onClosed={() => {
                  choosingUnit.current = false;
                  onCustomDone?.(latest.current);
                }}
              />
            </View>
          </View>
          {!!error && (
            <Text style={[text.meta, styles.error]} accessibilityLiveRegion="polite">
              {error}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/** A task's own reminder. `fallback`: the default from Settings, in minutes. */
export function ReminderField({
  value,
  label = "Reminder",
  ...lead
}: Omit<LeadProps, "label"> & { label?: string; value: ReminderDraft; onChange: (d: ReminderDraft) => void; fallback: number }) {
  return <LeadControl {...lead} label={label} draft={value} leads={TASK_LEADS} />;
}

/** Instead of the fields when there's no account: the server sends the reminders. */
export function RemindersNeedAccount() {
  return <Text style={[text.meta, { color: color.label }]}>Reminders come with an account.</Text>;
}

/** A default in Settings: saves itself, a custom one on Enter or when you leave it. `onSave`: false when it was refused. */
export function LeadSetting({ value, onSave, ...lead }: Omit<LeadProps, "error"> & { value: number; onSave: (minutes: number) => Promise<boolean> }) {
  const { draft, error, change, done } = useLeadSetting(value, onSave);
  return <LeadControl {...lead} error={error} draft={draft} onChange={change} onCustomDone={(d) => void done(d)} leads={SETTINGS_LEADS} />;
}

const styles = StyleSheet.create({
  control: { gap: 12 },
  custom: { flexDirection: "row", gap: 12 },
  amount: { flex: 2 },
  unit: { flex: 3 },
  error: { color: color.error, marginTop: 8 },
});
