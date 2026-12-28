import { useState } from "react";
import { type LocalDate, todayOf } from "@planner/core";
import { dayLabel, useClock } from "@planner/app";
import { type FieldProps, PickField } from "./field";
import { CalendarIcon } from "./icons";
import { MonthCalendar } from "./month-calendar";
import { Picker, useSheetClose } from "./sheet";

/** A day, picked from a month (DESIGN.md "Date & time fields"). "" = none. `required`: it can't be cleared. */
export function DateField({
  value,
  onChange,
  required,
  placeholder = "No date",
  min,
  max,
  ...field
}: FieldProps & {
  value: LocalDate | "";
  onChange: (value: LocalDate | "") => void;
  required?: boolean;
  placeholder?: string;
  min?: LocalDate;
  max?: LocalDate;
}) {
  const today = todayOf(useClock());
  const [open, setOpen] = useState(false);
  const clear = required ? undefined : () => onChange("");
  return (
    <>
      <PickField {...field} icon={CalendarIcon} value={value && dayLabel(value, today)} placeholder={placeholder} onPress={() => setOpen(true)} onClear={clear} />
      {open && (
        <Picker label={field.label} onClosed={() => setOpen(false)}>
          <Month value={value} today={today} min={min} max={max} onPick={onChange} onClear={clear} />
        </Picker>
      )}
    </>
  );
}

/** A tap picks and closes. */
function Month({
  value,
  onPick,
  onClear,
  ...month
}: {
  value: LocalDate | "";
  today: LocalDate;
  min?: LocalDate;
  max?: LocalDate;
  onPick: (day: LocalDate) => void;
  onClear?: () => void;
}) {
  const close = useSheetClose();
  const andClose = (change: () => void) => {
    change();
    close();
  };
  return <MonthCalendar {...month} value={value || undefined} onPick={(day) => andClose(() => onPick(day))} onClear={value && onClear ? () => andClose(onClear) : undefined} />;
}
