/**
 * What the forms of a whole routine start with, check and save: new, edit, its dates, and the
 * copy that starts it again. The rules are core's; each app draws its own fields.
 */
import { type Issue, type LocalDate, type Routine, type RoutineFields, addDays, createRoutine, diffDays, isDraft, lastDoneDay, maxDate, type Task } from "@planner/core";
import { routineTone } from "./routine-view";
import { dayShort } from "./task-view";
import type { Tone } from "./tones";

export interface RoutineDates {
  startDate: LocalDate;
  endDate: LocalDate;
}

/** A new routine starts today and lasts 12 weeks, until told otherwise. */
export const newRoutineDates = (today: LocalDate): RoutineDates => ({ startDate: today, endDate: addDays(today, 83) });

/** A copy starts the day after the old one ends, or today if that's later, and lasts as long. */
export function restartDates(routine: Routine, today: LocalDate): RoutineDates {
  const startDate = maxDate(today, addDays(routine.endDate, 1));
  return { startDate, endDate: addDays(startDate, diffDays(routine.startDate, routine.endDate)) };
}

export type RoutineErrors = Partial<Record<"title" | "startDate" | "endDate" | "form", string>>;

/** The first message for each field of a form ("form" = about none of them). */
export function issuesByField(issues: Issue[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) out[(i.field ?? "form").split(".")[0]!] ??= i.message;
  return out;
}

/** What's wrong with a routine as it's written, by field; null when it can be saved. */
export function routineErrors(fields: RoutineFields): RoutineErrors | null {
  const check = createRoutine("preview", fields);
  return check.ok ? null : issuesByField(check.errors);
}

/** Title, purpose and color, as the form has them. */
export interface RoutineWords {
  title: string;
  purpose: string;
  color: Tone;
}

export const NEW_ROUTINE: RoutineWords = { title: "", purpose: "", color: "lilac" };
export const routineWords = (r: Routine): RoutineWords => ({ title: r.title, purpose: r.purpose ?? "", color: routineTone(r) });

/** Only what was changed in the form: the rest may have changed on another device meanwhile. */
export function changedWords(opened: RoutineWords, now: RoutineWords): Partial<RoutineWords> {
  return Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== opened[key as keyof RoutineWords]));
}

/** The form that changes its dates: a draft's are both free; once published, only the end moves. */
export function datesForm(routine: Routine): { title: string; description: string } {
  return isDraft(routine)
    ? { title: "Change dates", description: "It's a draft, so both dates are free. Once published, the start is locked." }
    : {
        title: "Change end date",
        description: "Earlier: not before its last done task, and touched tasks after the new end go away. Later: it keeps going until then.",
      };
}

/** The earliest end to offer, and why when it's its last done task. */
export function earliestEnd(routine: Routine, startDate: LocalDate, saved: Task[]): { day: LocalDate; why?: string } {
  const done = isDraft(routine) ? null : lastDoneDay(saved);
  return done !== null && done > startDate ? { day: done, why: `Its last done task is on ${dayShort(done)}.` } : { day: startDate };
}

/** What the new dates save, for `repos.routines.edit`. */
export const datesToSave = (routine: Routine, dates: RoutineDates): Partial<RoutineDates> => (isDraft(routine) ? dates : { endDate: dates.endDate });

/** Said once they're changed: "Fri 6 Nov → Mon 4 Jan." or "Ends Mon 4 Jan." */
export const datesSaved = (routine: Routine): string =>
  isDraft(routine) ? `${dayShort(routine.startDate)} → ${dayShort(routine.endDate)}.` : `Ends ${dayShort(routine.endDate)}.`;
