import type { LocalDate } from "@planner/core";
import type { RoutineDates, RoutineErrors } from "@planner/app";
import { DateField } from "@/ui/date-field";

/** When a routine starts and ends: every one ends. `start` false = it's locked, so only the end shows. `min`: the earliest end. */
export function PeriodFields({
  start,
  dates,
  min,
  endHelp,
  errors,
  onChange,
}: {
  start: boolean;
  dates: RoutineDates;
  min: LocalDate;
  endHelp?: string;
  errors: RoutineErrors;
  onChange: (dates: RoutineDates) => void;
}) {
  return (
    <>
      {start && <DateField required label="Starts" error={errors.startDate} value={dates.startDate} onChange={(startDate) => onChange({ ...dates, startDate })} />}
      <DateField required label="Ends" help={endHelp} error={errors.endDate} value={dates.endDate} min={min} onChange={(endDate) => onChange({ ...dates, endDate })} />
    </>
  );
}
