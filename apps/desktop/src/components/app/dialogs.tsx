/**
 * Dialogs for routines, entries and protocols (the flows the design references but
 * doesn't draw), built only from the design's components: fields, choice cards, radio
 * rows, step headings, buttons. Every check is @planner/core's; every write goes
 * through @planner/data. The task dialogs are in task-dialogs.tsx.
 */
import { useEffect, useState, type FormEvent } from "react";
import {
  type Routine,
  type Tag,
  isDraft,
  todayOf,
} from "@planner/core";
import type { StoredEntry } from "@planner/data";
import { useRepos } from "@planner/data/react";
import { cn } from "@/lib/cn";
import {
  addSlot,
  changeSlot,
  datesForm,
  datesSaved,
  datesToSave,
  digits,
  type EntryDraft,
  entryDraft,
  type EntryDraftErrors,
  entryFormNote,
  entryMoments,
  entryRemovedText,
  entrySavedText,
  entrySummary,
  type FormTag,
  FREQS,
  hasAccount,
  isCustomTone,
  luminance,
  MONTHS,
  NEW_ROUTINE,
  newRoutineDates,
  type Nth,
  NTHS,
  readEntryDraft,
  removeEntryQuestion,
  removeSlot,
  restartDates,
  type RoutineErrors,
  routineErrors,
  routineWords,
  type SlotDraft,
  slotsHelp,
  toggleWeekday,
  type Tone,
  TONE_NAMES,
  toneHex,
  toTagRefs,
  useAccount,
  useClock,
  usePlanLock,
  useSettings,
  useTagMap,
  WEEKDAY_SHORT,
  withDeadlines,
  withSlotStart,
} from "@planner/app";
import { act, actOk } from "@/lib/act";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogActions, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { DateField } from "@/components/ui/date-picker";
import { TimeField } from "@/components/ui/time-picker";
import { ChoiceCard, ChoiceGroup, RadioRow, StepHeading } from "@/components/ui/choice";
import { CloseIcon, CopyIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";
import { toast } from "@/components/ui/toast";
import { ColorPicker } from "@/components/ui/color-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { PlanLockNote } from "./plan-lock";
import { ProtocolPicker } from "./protocol-picker";
import { ReminderField, RemindersNeedAccount } from "./reminder-field";
import { TagBox } from "./tag-box";

type OpenProps = { open: boolean; onOpenChange: (o: boolean) => void };

/* ── Tone picker: preset swatches + a custom color ────────────────── */

const swatchBox = "size-7 rounded-btn border-2 transition-colors";

export function TonePicker({ value, onChange }: { value: Tone; onChange: (t: Tone) => void }) {
  const custom = isCustomTone(value);
  // Remember the last custom color so switching to a preset and back keeps it.
  const [lastCustom, setLastCustom] = useState<string | null>(custom ? value : null);
  const [customOpen, setCustomOpen] = useState(false);
  const tooDark = custom && luminance(value) < 0.3;

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Tone" className="flex flex-wrap gap-1.5">
        {TONE_NAMES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={value === t}
            aria-label={t}
            title={t}
            onClick={() => onChange(t)}
            className={cn(swatchBox, value === t ? "border-fg-white" : "border-transparent hover:border-ink-line-dash")}
          >
            <span className="m-auto block size-4 rounded-chip" style={{ background: toneHex(t) }} />
          </button>
        ))}

        {/* Custom: our own picker in a popover (never the browser's color dialog). */}
        <Popover open={customOpen} onOpenChange={setCustomOpen}>
          <PopoverTrigger
            aria-label="Custom color"
            title={lastCustom ? `Custom ${lastCustom}: click to change` : "Pick any color"}
            className={cn(swatchBox, "flex items-center justify-center", custom ? "border-fg-white" : "border-transparent hover:border-ink-line-dash")}
          >
            {lastCustom ? (
              <span className="block size-4 rounded-chip" style={{ background: lastCustom }} />
            ) : (
              <span
                aria-hidden
                className="flex size-4 items-center justify-center rounded-chip text-[11px] leading-none font-bold text-black"
                style={{ background: "conic-gradient(#F09C9C, #EDE08C, #96DCC0, #8EC8F8, #D8A4E8, #F09C9C)" }}
              >
                +
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align="start" className="p-2">
            <ColorPicker
              value={lastCustom ?? (custom ? value : toneHex(value))}
              onCancel={() => setCustomOpen(false)}
              onPick={(hex) => {
                setLastCustom(hex);
                onChange(hex as Tone);
                setCustomOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        {lastCustom && !custom && (
          <button
            type="button"
            onClick={() => onChange(lastCustom as Tone)}
            className="h-7 rounded-btn px-2 font-ui text-[11px] text-fg-label hover:bg-ink-line-faint hover:text-fg"
          >
            Use custom
          </button>
        )}
      </div>
      {custom && (
        <span className={cn("font-ui text-[11px]", tooDark ? "text-error" : "text-fg-label")}>
          {tooDark
            ? `${value.toUpperCase()} is quite dark. Done tiles put dark text on it, so it may be hard to read.`
            : `Custom ${value.toUpperCase()}`}
        </span>
      )}
    </div>
  );
}

/* ── Routine: new, edit, dates, duplicate ─────────────────────────── */

/** A new routine: always a draft (nothing shows until it's published). */
export function NewRoutineDialog({ open, onOpenChange, onCreated }: OpenProps & { onCreated: (id: string) => void }) {
  const locked = usePlanLock() !== null;
  const repos = useRepos();
  const today = todayOf(useClock());
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(() => newRoutineDates(today).endDate);
  const [tone, setTone] = useState<Tone>(NEW_ROUTINE.color);
  const [errors, setErrors] = useState<RoutineErrors>({});

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setPurpose("");
    setStart(today);
    setEnd(newRoutineDates(today).endDate);
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fields = { title, purpose, startDate: start, endDate: end, color: tone };
    const wrong = routineErrors(fields);
    if (wrong) return setErrors(wrong);
    const r = await act(repos.routines.create(fields));
    if (!r) return;
    onOpenChange(false);
    onCreated(r.id);
    toast("Draft created. Add entries, then publish it.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New routine" description="It starts as a draft: nothing shows in Todo or Calendar until you publish it. Every routine ends.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Title" error={errors.title}>
            {(a) => <Input {...a} kind="title" autoFocus placeholder="Exercise plan" value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="Purpose" help="Just text: the why.">
            {(a) => <Input {...a} placeholder="Get stronger and have more energy" value={purpose} onChange={(e) => setPurpose(e.target.value)} />}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts" error={errors.startDate}>
              {(a) => <DateField {...a} required value={start} onChange={setStart} placeholder="Pick a day" />}
            </Field>
            <Field label="Ends" error={errors.endDate}>
              {(a) => <DateField {...a} required value={end} onChange={setEnd} min={start || undefined} placeholder="Pick a day" />}
            </Field>
          </div>
          <Field label="Color">{() => <TonePicker value={tone} onChange={setTone} />}</Field>
          <PlanLockNote />
          <DialogActions>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locked}>
              Create draft
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Title, purpose, color — free at any time. */
export function EditRoutineDialog({ routine, ...p }: OpenProps & { routine: Routine }) {
  const locked = usePlanLock() !== null;
  const repos = useRepos();
  const words = routineWords(routine);
  const [title, setTitle] = useState(words.title);
  const [purpose, setPurpose] = useState(words.purpose);
  const [tone, setTone] = useState(words.color);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!p.open) return;
    const now = routineWords(routine);
    setTitle(now.title);
    setPurpose(now.purpose);
    setTone(now.color);
    setError(undefined);
  }, [p.open, routine]);

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent title="Edit routine">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!title.trim()) return setError("The title can't be empty.");
            if (await act(repos.routines.edit(routine.id, { title, purpose, color: tone }), "Saved.")) p.onOpenChange(false);
          }}
        >
          <Field label="Title" error={error}>
            {(a) => <Input {...a} kind="title" value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <Field label="Purpose">{(a) => <Input {...a} value={purpose} onChange={(e) => setPurpose(e.target.value)} />}</Field>
          <Field label="Color">{() => <TonePicker value={tone} onChange={setTone} />}</Field>
          <PlanLockNote />
          <DialogActions>
            <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locked}>
              Save
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Draft: both dates are free. Published: only the end (not before the last done task). */
export function DatesDialog({ routine, ...p }: OpenProps & { routine: Routine }) {
  const locked = usePlanLock() !== null;
  const repos = useRepos();
  const draft = isDraft(routine);
  const [start, setStart] = useState(routine.startDate);
  const [end, setEnd] = useState(routine.endDate);
  useEffect(() => {
    if (!p.open) return;
    setStart(routine.startDate);
    setEnd(routine.endDate);
  }, [p.open, routine]);

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent
        {...datesForm(routine)}
        width={420}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const out = await act(repos.routines.edit(routine.id, datesToSave(routine, { startDate: start, endDate: end })));
            if (!out) return;
            p.onOpenChange(false);
            toast(datesSaved(out));
          }}
        >
          <div className={cn("grid gap-3", draft && "grid-cols-2")}>
            {draft && <Field label="Starts">{(a) => <DateField {...a} required value={start} onChange={setStart} />}</Field>}
            <Field label="Ends">{(a) => <DateField {...a} required value={end} onChange={setEnd} min={start} />}</Field>
          </div>
          <PlanLockNote />
          <DialogActions>
            <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locked}>
              Change
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Restarting = duplicating into a new draft: same entries (as they are now), new dates. */
export function DuplicateDialog({ routine, onCreated, ...p }: OpenProps & { routine: Routine; onCreated: (id: string) => void }) {
  const locked = usePlanLock() !== null;
  const repos = useRepos();
  const today = todayOf(useClock());
  const dates = restartDates(routine, today);
  const [title, setTitle] = useState(routine.title);
  const [start, setStart] = useState(dates.startDate);
  const [end, setEnd] = useState(dates.endDate);
  useEffect(() => {
    if (!p.open) return;
    setTitle(routine.title);
    setStart(dates.startDate);
    setEnd(dates.endDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, routine]);

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent
        title={`Duplicate “${routine.title}”`}
        description="The copy is a new draft with the same entries (as they are now) and new dates. Adjust it, then publish. Each period keeps its own history."
        width={460}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const copy = await act(repos.routines.duplicate(routine.id, { title, startDate: start, endDate: end }));
            if (!copy) return;
            p.onOpenChange(false);
            onCreated(copy.id);
            toast("Duplicated as a draft. Check it, then publish.");
          }}
        >
          <Field label="Title">{(a) => <Input {...a} kind="title" value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">{(a) => <DateField {...a} required value={start} onChange={setStart} />}</Field>
            <Field label="Ends">{(a) => <DateField {...a} required value={end} onChange={setEnd} min={start} />}</Field>
          </div>
          <PlanLockNote />
          <DialogActions>
            <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locked}>
              <CopyIcon />
              Duplicate
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── New protocol ─────────────────────────────────────────────────── */

export function NewProtocolDialog({ open, onOpenChange, onCreated }: OpenProps & { onCreated: (id: string) => void }) {
  const locked = usePlanLock() !== null;
  const repos = useRepos();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (open) {
      setTitle("");
      setError(undefined);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New protocol" description="A list of steps to remember. Add the steps on the next screen." width={420}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!title.trim()) return setError("The title can't be empty.");
            const p = await act(repos.protocols.create(title));
            if (!p) return;
            onOpenChange(false);
            onCreated(p.id);
          }}
          className="flex flex-col gap-4"
        >
          <Field label="Title" error={error}>
            {(a) => <Input {...a} kind="title" autoFocus placeholder="Shower" value={title} onChange={(e) => setTitle(e.target.value)} />}
          </Field>
          <PlanLockNote />
          <DialogActions>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locked}>
              Create protocol
            </Button>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── Routine entry (what + when) ──────────────────────────────────── */

/**
 * An entry: what (title, notes, tags, length, protocol) + when (the rule, then times or a
 * count). What its fields do to each other and what they save is @planner/app's
 * (`entry-draft.ts`); a draft just overwrites, a published routine gets a new version from today on.
 */
export function EntryDialog({ routine, entry, ...p }: OpenProps & { routine: Routine; entry?: StoredEntry }) {
  const locked = usePlanLock() !== null;
  const settings = useSettings();
  /** Without an account the reminder fields are hidden (and keep what they had). */
  const reminders = hasAccount(useAccount());
  const repos = useRepos();
  const today = todayOf(useClock());
  const tagMap = useTagMap();
  const draft = isDraft(routine);
  /** The entry as it is now (its latest version). */
  const now = entry?.versions[entry.versions.length - 1];
  const [form, setForm] = useState(() => entryDraft(now, today));
  const [tags, setTags] = useState<FormTag[]>([]);
  const [errors, setErrors] = useState<EntryDraftErrors>({});
  const [confirmRemove, setConfirmRemove] = useState(false);
  const write = (patch: Partial<EntryDraft>) => setForm((d) => ({ ...d, ...patch }));

  useEffect(() => {
    if (!p.open) return;
    setForm(entryDraft(now, today));
    setTags((now?.tags ?? []).map((id) => tagMap.get(id)).filter((t): t is Tag => !!t));
    setErrors({});
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, entry]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const read = readEntryDraft(form, now);
    if ("errors" in read) return setErrors(read.errors);
    const refs = toTagRefs(tags);
    const saved = await act(entry ? repos.routines.changeEntry(entry.id, read.blueprint, refs) : repos.routines.addEntry(routine.id, read.blueprint, refs));
    if (!saved) return;
    p.onOpenChange(false);
    toast(entrySavedText(routine, !entry));
  }

  async function remove() {
    if (!entry) return;
    if (!(await actOk(repos.routines.removeEntry(entry.id)))) return;
    p.onOpenChange(false);
    toast(entryRemovedText(routine));
  }

  const { freq, slots, deadlineOpen } = form;
  const unit = FREQS.find((f) => f.v === freq)!.unit;
  const moments = entryMoments(form);
  // Live, like the task form: "Time 1: the deadline (09:30) is before it ends (10:00)."
  const summary = entrySummary(form, routine, today, now);
  const withStartCount = slots.filter((s) => s.startTime).length;
  const endLabel = withStartCount === slots.length ? "End" : withStartCount === 0 ? "Length" : "End / length";
  const rowCols = deadlineOpen ? "grid-cols-[minmax(0,1fr)_12px_minmax(0,1fr)_minmax(0,1fr)_32px]" : "grid-cols-[minmax(0,1fr)_12px_minmax(0,1fr)_32px]";
  const setSlot = (i: number, change: (x: SlotDraft) => SlotDraft) => setForm((d) => changeSlot(d, i, change));

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent
        title={entry ? "Edit entry" : "Add entry"}
        description={entryFormNote(routine, !entry)}
        width={580}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="What" error={errors.title}>
            {(a) => <Input {...a} kind="title" autoFocus placeholder="Gym" value={form.title} onChange={(e) => write({ title: e.target.value })} />}
          </Field>

          <StepHeading n={1}>How often</StepHeading>
          <ChoiceGroup label="How often" columns={4}>
            {FREQS.map((f) => (
              <ChoiceCard key={f.v} label={f.label} sub={f.sub} selected={freq === f.v} onClick={() => write({ freq: f.v })} />
            ))}
          </ChoiceGroup>
          <div className="flex flex-wrap items-center gap-2 font-ui text-[13px] text-fg-secondary">
            Every
            <Input aria-label="Interval" inputMode="numeric" className="w-14 text-center" value={form.interval} onChange={(e) => write({ interval: digits(e.target.value) })} />
            {Number(form.interval) === 1 ? unit : `${unit}s`}
            {errors.interval && <span className="text-error">{errors.interval}</span>}
          </div>
          {freq === "weekly" && (
            <div className="flex flex-col gap-1.5">
              <div role="group" aria-label="Days" className="flex flex-wrap gap-1.5">
                {WEEKDAY_SHORT.map((label, i) => {
                  const d = i + 1;
                  const on = form.weekdays.includes(d);
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setForm((x) => toggleWeekday(x, d))}
                      className={cn(
                        "h-7 min-w-11 rounded-btn px-2 font-ui text-[12px] transition-colors",
                        on ? "bg-fg-white font-semibold text-black" : "bg-ink-fill text-fg hover:bg-ink-fill-hover",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {errors.weekdays && <span className="font-ui text-[12px] text-error">{errors.weekdays}</span>}
            </div>
          )}
          {freq === "monthly" && (
            <ChoiceGroup label="Which day of the month">
              <RadioRow
                label={
                  <span className="flex items-center gap-2">
                    On the
                    <Input
                      aria-label="Day of the month"
                      inputMode="numeric"
                      className="h-7 w-12 text-center"
                      value={form.monthDay}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => write({ monthDay: digits(e.target.value) })}
                    />
                  </span>
                }
                example="The 31st falls on the last day in shorter months"
                selected={form.monthBy === "day"}
                onClick={() => write({ monthBy: "day" })}
              />
              <RadioRow
                label={
                  <span className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    On the
                    <Select aria-label="Which one" className="h-7 w-[84px]" value={form.nth} onChange={(e) => write({ nth: Number(e.target.value) as Nth, monthBy: "weekday" })}>
                      {NTHS.map((n) => (
                        <option key={n.v} value={n.v}>
                          {n.label}
                        </option>
                      ))}
                    </Select>
                    <Select aria-label="Weekday" className="h-7 w-[84px]" value={form.nthWeekday} onChange={(e) => write({ nthWeekday: Number(e.target.value), monthBy: "weekday" })}>
                      {WEEKDAY_SHORT.map((w, i) => (
                        <option key={w} value={i + 1}>
                          {w}
                        </option>
                      ))}
                    </Select>
                  </span>
                }
                example="e.g. the last Friday"
                selected={form.monthBy === "weekday"}
                onClick={() => write({ monthBy: "weekday" })}
              />
            </ChoiceGroup>
          )}
          {freq === "yearly" && (
            <div className="flex items-center gap-2 font-ui text-[13px] text-fg-secondary">
              On
              <Input aria-label="Day" inputMode="numeric" className="w-14 text-center" value={form.yearDay} onChange={(e) => write({ yearDay: digits(e.target.value) })} />
              <Select aria-label="Month" className="w-[150px]" value={form.yearMonth} onChange={(e) => write({ yearMonth: Number(e.target.value) })}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={i + 1}>
                    {m}
                  </option>
                ))}
              </Select>
              {(errors.day || errors.month) && <span className="text-error">{errors.day ?? errors.month}</span>}
            </div>
          )}
          {freq === "monthly" && errors.day && <span className="font-ui text-[12px] text-error">{errors.day}</span>}

          <StepHeading n={2}>Each day gets</StepHeading>
          <ChoiceGroup label="Each day gets">
            <RadioRow label="Fixed times" example="18:00, or 08:00 / 14:00 / 20:00, or just “sometime that day”" selected={form.perDay === "times"} onClick={() => write({ perDay: "times" })} />
            <RadioRow label="A count" example="Water 4 times a day" selected={form.perDay === "count"} onClick={() => write({ perDay: "count" })} />
          </ChoiceGroup>
          {form.perDay === "times" ? (
            <div className="flex flex-col gap-2">
              {slots.map((s, i) => (
                <div key={i} className={cn("grid items-end gap-2", rowCols)}>
                  <Field label={i === 0 ? "Start" : ""}>
                    {(a) => (
                      <TimeField
                        {...a}
                        aria-label={`Time ${i + 1} start`}
                        placeholder="Any time"
                        value={s.startTime}
                        onChange={(v) => setSlot(i, (x) => withSlotStart(x, v))}
                      />
                    )}
                  </Field>
                  <span aria-hidden className="flex h-9 items-center justify-center font-ui text-[13px] text-fg-label">
                    {s.startTime ? "→" : ""}
                  </span>
                  <Field label={i === 0 ? endLabel : ""}>
                    {(a) =>
                      s.startTime ? (
                        <TimeField
                          {...a}
                          aria-label={`Time ${i + 1} end`}
                          placeholder="No end"
                          aria-invalid={!!errors.times}
                          value={s.endTime}
                          onChange={(v) => setSlot(i, (x) => ({ ...x, endTime: v }))}
                        />
                      ) : (
                        <Input
                          {...a}
                          aria-label={`Time ${i + 1} length`}
                          placeholder="e.g. 20m"
                          value={s.length}
                          onChange={(e) => setSlot(i, (x) => ({ ...x, length: e.target.value }))}
                        />
                      )
                    }
                  </Field>
                  {deadlineOpen && (
                    <Field label={i === 0 ? "Deadline" : ""}>
                      {(a) => (
                        <TimeField
                          {...a}
                          aria-label={`Time ${i + 1} deadline`}
                          placeholder="No deadline"
                          value={s.dueTime}
                          onChange={(v) => setSlot(i, (x) => ({ ...x, dueTime: v }))}
                        />
                      )}
                    </Field>
                  )}
                  {slots.length > 1 ? (
                    <IconButton label={`Remove time ${i + 1}`} tone="muted" onClick={() => setForm((d) => removeSlot(d, i))}>
                      <CloseIcon size={10} />
                    </IconButton>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
              {errors.times && <span className="font-ui text-[12px] text-error">{errors.times}</span>}
              <div className="flex flex-wrap items-center gap-x-1">
                <Button size="sm" variant="ghost" className="-ml-3" onClick={() => setForm(addSlot)}>
                  <PlusIcon size={10} />
                  Add a time
                </Button>
                {deadlineOpen ? (
                  <Button size="sm" variant="ghost" onClick={() => setForm((d) => withDeadlines(d, false))}>
                    <CloseIcon size={10} />
                    {slots.length > 1 ? "Remove deadlines" : "Remove deadline"}
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setForm((d) => withDeadlines(d, true))}>
                    <PlusIcon size={10} />
                    Add a deadline
                  </Button>
                )}
              </div>
              <span className="font-ui text-[11px] leading-[15px] text-fg-label">
                {slotsHelp(deadlineOpen)}
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Field label="How many times a day" error={errors.count}>
                {(a) => <Input {...a} inputMode="numeric" value={form.count} onChange={(e) => write({ count: digits(e.target.value) })} />}
              </Field>
              <Field label="All by (optional)">{(a) => <TimeField {...a} placeholder="No deadline" value={form.countDue} onChange={(countDue) => write({ countDue })} />}</Field>
              <Field label="Length" help="How long each one takes, e.g. 5m" error={errors.duration}>
                {(a) => <Input {...a} placeholder="—" value={form.countLength} onChange={(e) => write({ countLength: e.target.value })} />}
              </Field>
            </div>
          )}

          {(moments.start || moments.due) &&
            (reminders ? (
              <div className="grid grid-cols-2 gap-3">
                {moments.start && (
                  <ReminderField moment="start" value={form.remindStart} onChange={(remindStart) => write({ remindStart })} fallback={settings.beforeStart} error={errors.remindStart} />
                )}
                {moments.due && (
                  <ReminderField
                    moment="deadline"
                    label="Deadline reminder"
                    value={form.remindDue}
                    onChange={(remindDue) => write({ remindDue })}
                    fallback={settings.beforeDue}
                    error={errors.remindDue}
                  />
                )}
              </div>
            ) : (
              <RemindersNeedAccount />
            ))}

          <div className="flex flex-col gap-4 border-t border-ink-line-soft pt-4">
            <Field label="Tags">{(a) => <TagBox {...a} value={tags} onChange={setTags} known={[...tagMap.values()]} />}</Field>
            <Field label="Notes">{(a) => <Textarea {...a} className="min-h-[64px]" value={form.notes} onChange={(e) => write({ notes: e.target.value })} />}</Field>
            <Field label="Protocol">{() => <ProtocolPicker value={form.protocolId} onChange={(protocolId) => write({ protocolId })} />}</Field>
          </div>

          {(summary.next || summary.warnings.length > 0) && (
            <div aria-live="polite" className="flex flex-col gap-1 rounded-card bg-ink-well px-3 py-2.5">
              {summary.next && <span className="font-ui text-[12px] leading-[18px] text-fg-secondary">{summary.next}</span>}
              {summary.warnings.map((w) => (
                <span key={w} className="font-ui text-[12px] leading-[18px] text-error">
                  {w}
                </span>
              ))}
            </div>
          )}
          {errors.form && <p className="m-0 font-ui text-[12px] text-error">{errors.form}</p>}

          <PlanLockNote />
          <DialogActions>
            {entry && (
              <Button variant="danger" className="mr-auto" disabled={locked} onClick={() => (draft ? void remove() : setConfirmRemove(true))}>
                <TrashIcon />
                Remove entry
              </Button>
            )}
            <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={locked}>
              {entry ? "Save entry" : "Add entry"}
            </Button>
          </DialogActions>
        </form>
        <ConfirmDialog
          open={confirmRemove}
          onOpenChange={setConfirmRemove}
          {...removeEntryQuestion(form.title)}
          confirmLabel="Remove entry"
          onConfirm={() => void remove()}
        />
      </DialogContent>
    </Dialog>
  );
}

/* ── Confirm (destructive) ────────────────────────────────────────── */

/** A yes/no question. `danger` (default) for deleting; `primary` for big but safe steps (publish, end). */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel = "Keep it",
  variant = "danger",
  onConfirm,
  ...p
}: OpenProps & {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  onConfirm: () => void;
}) {
  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent title={title} width={420}>
        <p className="read m-0 text-[15px] leading-[21px] text-fg-secondary">{body}</p>
        <DialogActions>
          <Button variant="ghost" onClick={() => p.onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            onClick={() => {
              onConfirm();
              p.onOpenChange(false);
            }}
          >
            {variant === "danger" && <TrashIcon />}
            {confirmLabel}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
