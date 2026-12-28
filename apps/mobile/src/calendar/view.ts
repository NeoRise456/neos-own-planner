import type { Clock, LocalDate } from "@planner/core";
import type { Palette } from "@planner/app";

/** What the three views get: all on the same day. */
export interface ViewProps {
  day: LocalDate;
  today: LocalDate;
  clock: Clock;
  palette: Palette;
  tagFilter: string | null;
  onTag: (id: string | null) => void;
  /** Goes to a day, staying in this view. */
  onDay: (day: LocalDate) => void;
  /** Goes to a day's hours. */
  onOpenDay: (day: LocalDate) => void;
}
