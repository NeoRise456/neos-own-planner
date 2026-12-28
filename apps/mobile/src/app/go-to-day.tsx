import { todayOf } from "@planner/core";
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
  const { day, set } = useUi();
  const close = useSheetClose();
  return (
    <MonthCalendar
      value={day ?? today}
      today={today}
      onPick={(picked) => {
        set({ day: picked === today ? null : picked });
        close();
      }}
    />
  );
}
