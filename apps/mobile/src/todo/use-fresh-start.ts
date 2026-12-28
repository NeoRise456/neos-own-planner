import { useEffect } from "react";
import { AppState } from "react-native";
import { type LocalDate, todayOf } from "@planner/core";
import { currentClock } from "@planner/app";
import { useUi } from "@/stores/ui";

const AWAY_MS = 60 * 60_000;

/** Coming back after an hour, or on another day, starts on today with every task, not where you left it. */
export function useFreshStart() {
  useEffect(() => {
    let left: { at: number; today: LocalDate } | null = null;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") left = { at: Date.now(), today: todayOf(currentClock()) };
      if (state !== "active" || !left) return;
      if (Date.now() - left.at > AWAY_MS || left.today !== todayOf(currentClock())) useUi.setState(({ calOpened }) => ({ day: null, tagFilter: null, calDay: null, calTagFilter: null, calView: "day", calOpened: calOpened + 1 }));
      left = null;
    });
    return () => sub.remove();
  }, []);
}
