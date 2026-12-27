import { useEffect, useRef, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { formatOffset, useUi } from "@/stores/ui";
import { useNow } from "@/lib/use-now";
import type { SettingsChanges } from "@planner/core";
import { useData } from "@planner/data/react";
import { useAccount } from "@/lib/account";
import { actOk } from "@/lib/data-hooks";
import { hasAccount } from "@/lib/plan-lock";
import { systemOffset, useSettings, useStoredSettings } from "@/lib/settings";
import { startupLocked, useStartup } from "@/lib/startup";
import { Label } from "@/components/ui/bits";
import { Select } from "@/components/ui/field";
import { TimeField } from "@/components/ui/time-picker";
import { Toggle } from "@/components/ui/toggle";
import { ChevronRightIcon } from "@/components/ui/icons";
import { TagManager } from "@/components/app/tag-manager";
import { AccountSettings, useAccountDescription } from "@/components/app/account";
import { LeadSetting, RemindersNeedAccount } from "@/components/app/reminder-field";
import { cn } from "@/lib/cn";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

/** UTC−12:00 … UTC+14:00 in 30-minute steps. */
const OFFSETS = Array.from({ length: (14 + 12) * 2 + 1 }, (_, i) => -12 * 60 + i * 30);

/** Saves a change to the account-wide settings (lib/settings.ts); a refusal becomes a toast. */
function useSaveSettings() {
  const { repos } = useData();
  return async (changes: SettingsChanges): Promise<boolean> => (repos ? actOk(repos.settings.edit(changes)) : false);
}

/**
 * Settings — not drawn in the design. Each section is a row: what it is and what it
 * does on the left, its controls in a panel on the right (stacks below 1280px).
 * Every control saves itself; nothing to submit.
 */
function SettingsPage() {
  const { showDone, showCancelled, calStartHour, set } = useUi();
  const now = useNow();
  const zone = useStoredSettings().offset;
  const save = useSaveSettings();
  const accountDescription = useAccountDescription();
  return (
    <main className="min-w-0 flex-1 px-12 pt-11 pb-20">
      <div className="mx-auto flex max-w-[680px] flex-col min-[1280px]:max-w-[960px]">
        <Label>Settings</Label>
        <h1 className="read mt-2 mb-0 text-[34px] leading-[38px] font-extrabold tracking-[-.02em] text-fg-white">Settings</h1>

        <Section id="account" title="Account" description={accountDescription}>
          <AccountSettings />
        </Section>

        <Section
          id="time"
          title="Time zone"
          description="Moves “now”: the calendar's now line, which day is today, and when a task's time runs out. It never changes the times you gave your tasks."
        >
          <div className="flex flex-wrap items-end justify-between gap-6">
            <label className="flex flex-col gap-2 font-ui text-[12px] text-fg-secondary">
              UTC offset
              {/* Not set = follows the computer's zone, on each device its own. */}
              <Select
                className="w-[260px]"
                value={zone ?? ""}
                onChange={(e) => void save({ offset: e.target.value === "" ? null : Number(e.target.value) })}
              >
                <option value="">{`This computer's (${formatOffset(systemOffset())})`}</option>
                {(zone === undefined || OFFSETS.includes(zone) ? OFFSETS : [zone, ...OFFSETS]).map((o) => (
                  <option key={o} value={o}>
                    {formatOffset(o)}
                  </option>
                ))}
              </Select>
            </label>
            {/* What the setting produces: the time it makes "now". */}
            <div className="flex flex-col items-end gap-1.5" aria-live="polite">
              <span className="font-ui text-[11px] text-fg-label">Now, with this zone</span>
              <span className="glyph text-[34px] leading-none tracking-[.04em] text-fg-white tabular-nums">{now.label}</span>
              <span className="font-ui text-[12px] text-fg-secondary uppercase">{now.dateLabel}</span>
            </div>
          </div>
        </Section>

        <Section id="calendar" title="Calendar" description="The week shows the whole day, 00:00 to 24:00, and scrolls. This is the hour at the top when you open it.">
          <label className="flex w-[200px] flex-col gap-2 font-ui text-[12px] text-fg-secondary">
            Opens at
            <Select className="w-[200px]" value={calStartHour} onChange={(e) => set({ calStartHour: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {`${String(h).padStart(2, "0")}:00`}
                </option>
              ))}
            </Select>
          </label>
        </Section>

        <Section id="todo" title="Todo lists" description="Whether the Done and Cancelled lists start open when you open a day.">
          <div className="flex flex-col divide-y divide-ink-line">
            <Row label="Done list starts open" hint="Ticked tasks, in the order you did them." checked={showDone} onChange={(v) => set({ showDone: v })} />
            <Row label="Cancelled list starts open" hint="Tasks that won't happen; they still count as history." checked={showCancelled} onChange={(v) => set({ showCancelled: v })} />
          </div>
        </Section>

        <RemindersSection />

        <StartupSection />

        <Section
          id="tags"
          title="Tags"
          description="Rename a tag and every task with it follows. Give it a name another tag has and you can merge the two. Deleting a tag takes it off its tasks; the tasks stay."
        >
          <TagManager />
        </Section>

        <Section
          id="testing"
          title="For testing"
          description="Every component of the app on one page, clickable, for checking the design. It doesn't touch your tasks."
        >
          <Link
            to="/components"
            className="flex h-12 items-center justify-between rounded-card bg-ink-fill px-[14px] font-ui text-[13px] text-fg no-underline transition-colors duration-[120ms] hover:bg-ink-fill-hover"
          >
            Component sheet: every component, clickable
            <ChevronRightIcon size={10} className="text-fg-label" />
          </Link>
        </Section>
      </div>
    </main>
  );
}

/** One settings section: title + description beside a panel (stacked when narrow). */
function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`set-${id}`}
      className="mt-8 grid gap-4 border-t border-ink-line-soft pt-8 min-[1280px]:grid-cols-[280px_minmax(0,1fr)] min-[1280px]:gap-10"
    >
      <div className="flex flex-col gap-2 pt-1">
        <h2 id={`set-${id}`} className="m-0 font-ui text-[14px] font-normal text-fg-white">
          {title}
        </h2>
        <p className="m-0 font-ui text-[12px] leading-[18px] text-fg-label">{description}</p>
      </div>
      <div className="rounded-tile bg-ink-raised p-5">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={cn("flex items-center justify-between gap-6 py-3 first:pt-0 last:pb-0", disabled ? "cursor-default" : "cursor-pointer")}>
      <span className="flex flex-col gap-1">
        <span className="font-ui text-[13px] text-fg">{label}</span>
        <span className="font-ui text-[12px] text-fg-label">{hint}</span>
      </span>
      <Toggle checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

/**
 * The reminder defaults (TASK.md "Reminders"), the same on every device of the account: the
 * server sends the reminders, so without an account there's only the line that says so.
 */
function RemindersSection() {
  const settings = useSettings();
  const save = useSaveSettings();
  const account = hasAccount(useAccount());
  return (
    <Section
      id="reminders"
      title="Reminders"
      description="A notification before a task starts and before its deadline. These are the defaults; a task or a routine entry can have its own."
    >
      {account ? (
        <div className="flex flex-col divide-y divide-ink-line">
          <div className="grid grid-cols-2 items-start gap-3 pb-5">
            <LeadSetting moment="start" label="Before a task starts" value={settings.beforeStart} onSave={(m) => save({ beforeStart: m })} />
            <LeadSetting moment="deadline" label="Before a deadline" value={settings.beforeDue} onSave={(m) => save({ beforeDue: m })} />
          </div>
          <div className="flex flex-col gap-4 pt-4">
            <Row
              label="Morning summary"
              hint="One notification with the day: how many tasks, the first one, what's due."
              checked={settings.summaryOn}
              onChange={(v) => void save({ summaryOn: v })}
            />
            {settings.summaryOn && <SummaryTime value={settings.summaryAt} onSave={(t) => void save({ summaryAt: t })} />}
          </div>
        </div>
      ) : (
        <RemindersNeedAccount />
      )}
    </Section>
  );
}

/** The time wheels change the value many times as they turn: saved once they stop. */
function SummaryTime({ value, onSave }: { value: string; onSave: (time: string) => void }) {
  const [time, setTime] = useState(value);
  const pending = useRef<{ timer: number; save: () => void } | null>(null);
  useEffect(() => setTime(value), [value]);
  // Leaving Settings before that: saved at once.
  useEffect(
    () => () => {
      if (!pending.current) return;
      window.clearTimeout(pending.current.timer);
      pending.current.save();
    },
    [],
  );

  function change(next: string) {
    setTime(next);
    if (pending.current) window.clearTimeout(pending.current.timer);
    const run = () => {
      pending.current = null;
      if (next !== value) onSave(next);
    };
    pending.current = { timer: window.setTimeout(run, 600), save: run };
  }

  return (
    <label className="flex w-[200px] flex-col gap-2 font-ui text-[12px] text-fg-secondary">
      Sent at
      <TimeField aria-label="Morning summary time" required value={time} onChange={change} />
    </label>
  );
}

/**
 * "Open when the computer starts" (lib/startup.ts). Only with an account: it's there for
 * reminders, and those need one. Without an account it shows only when it's already on
 * (turned on before accounts existed), so it can be turned off.
 */
function StartupSection() {
  const state = useAccount();
  const { on, failed, change } = useStartup();
  const noAccount = !hasAccount(state);
  if (noAccount && !on) return null;

  const hint =
    startupLocked ??
    (failed
      ? "Windows didn't accept the change. Try again."
      : noAccount
        ? "Without an account there are no reminders to wait for. Once off, it comes back when you sign in."
        : "Starts with Windows. You can also turn it off in Task Manager → Startup apps.");
  return (
    <Section id="startup" title="Startup" description="Open the planner when you sign in to the computer, so reminders arrive. Off unless you turn it on.">
      <Row label="Open when the computer starts" hint={hint} checked={on ?? false} disabled={startupLocked !== null || on === null} onChange={(v) => void change(v)} />
    </Section>
  );
}
