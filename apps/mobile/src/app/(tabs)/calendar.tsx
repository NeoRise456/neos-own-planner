/** Calendar (the desktop's `routes/calendar.tsx`): a day, the coming days or a month, all on the same chosen day. */
import { useCallback, useState } from "react";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { addDays, type LocalDate, todayOf } from "@planner/core";
import { useClock, usePalette } from "@planner/app";
import { useData } from "@planner/data/react";
import { format, parseISO } from "date-fns";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountAlert } from "@/account/alert";
import { AgendaView } from "@/calendar/agenda-view";
import { DayView } from "@/calendar/day-view";
import { monthAway, MonthView } from "@/calendar/month-view";
import type { ViewProps } from "@/calendar/view";
import { nav } from "@/lib/nav";
import { type CalendarView, useUi } from "@/stores/ui";
import { color, text, TOUCH } from "@/theme";
import { EmptyState } from "@/ui/bits";
import { Button, RoundButton } from "@/ui/button";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, SettingsIcon } from "@/ui/icons";
import { MonthCalendar } from "@/ui/month-calendar";
import { Picker, useSheetClose } from "@/ui/sheet";

const VIEWS: { view: CalendarView; label: string; step: string }[] = [
  { view: "day", label: "Day", step: "day" },
  { view: "agenda", label: "Agenda", step: "week" },
  { view: "month", label: "Month", step: "month" },
];

export default function Calendar() {
  const insets = useSafeAreaInsets();
  const { repos, unavailable } = useData();
  const clock = useClock();
  const palette = usePalette();
  const { calDay, calTagFilter: chosenTag, calView: view, calOpened, set } = useUi();
  const [picking, setPicking] = useState(false);
  /** The view a day was opened from: Back returns to it. */
  const [cameFrom, setCameFrom] = useState<{ view: CalendarView; opened: number } | null>(null);
  // A filter on a tag that was deleted or merged away since is no filter.
  const tagFilter = chosenTag && palette.tags.has(chosenTag) ? chosenTag : null;

  const today = todayOf(clock);
  const day = calDay ?? today;
  const goTo = (to: LocalDate) => set({ calDay: to === today ? null : to });
  const step = (by: 1 | -1) => goTo(view === "month" ? monthAway(day, by) : addDays(day, view === "day" ? by : by * 7));

  const backTo = view === "day" && cameFrom?.opened === calOpened ? cameFrom.view : null;
  useFocusEffect(
    useCallback(() => {
      if (!backTo) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        setCameFrom(null);
        set({ calView: backTo });
        return true;
      });
      return () => sub.remove();
    }, [backTo, set]),
  );

  const props: ViewProps = {
    day,
    today,
    clock,
    palette,
    tagFilter,
    onTag: (id) => set({ calTagFilter: id }),
    onDay: goTo,
    onOpenDay: (to) => {
      setCameFrom({ view, opened: calOpened });
      goTo(to);
      set({ calView: "day" });
    },
  };
  const { step: stepName } = VIEWS.find((v) => v.view === view)!;
  const year = day.slice(0, 4) === today.slice(0, 4) ? "" : " yyyy";
  const title = format(parseISO(day), view === "month" ? "MMMM yyyy" : `EEE d MMM${year}`);

  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.bar}>
          <View style={styles.views} accessibilityRole="tablist">
            {VIEWS.map((v) => {
              const on = v.view === view;
              return (
                <Pressable
                  key={v.view}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    setCameFrom(null);
                    set({ calView: v.view });
                  }}
                  style={styles.view}
                >
                  <Text style={[text.ui, { color: on ? color.white : color.label }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {v.label}
                  </Text>
                  <View style={[styles.under, on && { backgroundColor: color.white }]} />
                </Pressable>
              );
            })}
          </View>
          <View style={styles.right}>
            <AccountAlert />
            <RoundButton plain label="Settings" icon={SettingsIcon} onPress={nav.settings} />
          </View>
        </View>
        <View style={styles.dayRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint="Go to a day" onPress={() => setPicking(true)} style={styles.date}>
            <Text style={[text.title, styles.dateText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {title}
            </Text>
            <ChevronDownIcon color={color.label} />
          </Pressable>
          {day !== today && <Button label="Today" onPress={() => set({ calDay: null, calOpened: calOpened + 1 })} />}
          <RoundButton label={`Previous ${stepName}`} icon={ChevronLeftIcon} onPress={() => step(-1)} />
          <RoundButton label={`Next ${stepName}`} icon={ChevronRightIcon} onPress={() => step(1)} />
        </View>
      </View>

      {!repos ? (
        <EmptyState glyph="Db" title="Nothing can be saved here" body={unavailable} />
      ) : view === "day" ? (
        <DayView {...props} />
      ) : view === "agenda" ? (
        <AgendaView {...props} />
      ) : (
        <MonthView {...props} onMonth={step} />
      )}

      {repos && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New task"
          onPress={() => nav.newTask(day, "", { tag: tagFilter ?? "" })}
          style={({ pressed }) => [styles.add, pressed && { backgroundColor: color.primaryPressed }]}
        >
          <PlusIcon size={18} color={color.bg} />
        </Pressable>
      )}
      {picking && (
        <Picker label="Go to a day" onClosed={() => setPicking(false)}>
          <Days day={day} today={today} onPick={goTo} />
        </Picker>
      )}
    </View>
  );
}

function Days({ day, today, onPick }: { day: LocalDate; today: LocalDate; onPick: (day: LocalDate) => void }) {
  const close = useSheetClose();
  return (
    <MonthCalendar
      value={day}
      today={today}
      onPick={(picked) => {
        onPick(picked);
        close();
      }}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  top: { paddingHorizontal: 20, paddingBottom: 8, gap: 4 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  views: { flexShrink: 1, flexDirection: "row", gap: 20 },
  view: { minHeight: TOUCH, justifyContent: "center" },
  under: { position: "absolute", left: 0, right: 0, bottom: 8, height: 2 },
  right: { flexDirection: "row", alignItems: "center", marginRight: -9 },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  date: { flex: 1, minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 8 },
  dateText: { flexShrink: 1 },
  add: { position: "absolute", right: 16, bottom: 16, width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", backgroundColor: color.white },
});
