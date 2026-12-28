import { diffDays, addDays, todayOf } from "@planner/core";
import { useClock } from "@planner/app";
import { useUi } from "@/stores/ui";
import { MonthCalendar } from "@/ui/month-calendar";
import { Sheet, useSheetClose } from "@/ui/sheet";

/** Todo: any day, from a month. */
export default function GoToDay() {
  return (
    <Sheet label="Go to a day">
      <Days />
    </Sheet>
  );
}

function Days() {
  const today = todayOf(useClock());
  const { dayOffset, set } = useUi();
  const close = useSheetClose();
  return (
    <MonthCalendar
      value={addDays(today, dayOffset)}
      today={today}
      onPick={(day) => {
        set({ dayOffset: diffDays(today, day) });
        close();
      }}
    />
  );
}
