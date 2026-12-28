import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { type LocalDate, quickAddFields, todayOf } from "@planner/core";
import { currentClock, useDraftKeeper } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { format, parseISO } from "date-fns";
import { act } from "@/lib/act";
import { nav } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { color, font, radius, TOUCH } from "@/theme";
import { Button, RoundButton } from "@/ui/button";
import { PlusIcon } from "@/ui/icons";

const QUICK_ADD = "quick-add";

/**
 * The bar at the bottom of Todo: a title and Enter. It stays open to add several. A later day
 * gets the task; today or a past day makes it "anytime", shown today. The tag filter tags it.
 * + opens the full form, with what was typed as its title. It never moves, so a double tap on
 * Add doesn't land on it. What's typed is kept, so the system closing the app doesn't lose it.
 */
export function QuickAdd({ day, today, tagId }: { day: LocalDate; today: LocalDate; tagId: string | null }) {
  const repos = useRepos();
  const [draft, setDraft] = useState("");
  const keeper = useDraftKeeper<string>(QUICK_ADD);
  /** "Today" when this title was begun: typed at 23:59 for tomorrow, it still goes on that date at 00:01. */
  const begun = useRef<LocalDate>(undefined);
  const empty = !draft.trim();

  useEffect(() => {
    void act(repos.drafts.get<string>(QUICK_ADD)).then((kept) => {
      if (kept) setDraft((now) => now || kept);
    });
  }, [repos]);

  function write(next: string) {
    if (!draft) begun.current = todayOf(currentClock());
    setDraft(next);
    void (next.trim() ? keeper.keep(next) : keeper.drop());
  }

  async function add() {
    if (empty) return;
    const title = draft;
    setDraft("");
    void keeper.drop();
    const saved = await act(repos.tasks.create(quickAddFields(title, day, begun.current ?? today, tagId)));
    // Refused or failed: give the words back, unless something else was typed meanwhile.
    if (!saved) return setDraft((now) => now || title);
    useUi.setState(day < today ? { added: saved.id, day: null } : { added: saved.id });
  }

  function details() {
    nav.newTask(day, draft.trim());
    setDraft("");
    void keeper.drop();
  }

  const placeholder = day > today ? `Add a task for ${format(parseISO(day), "EEE d MMM")}` : "Add a task";
  return (
    <View style={styles.bar}>
      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={write}
        onSubmitEditing={() => void add()}
        submitBehavior="submit"
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={color.placeholder}
        selectionColor={color.label}
        cursorColor={color.white}
        accessibilityLabel={placeholder}
      />
      {!empty && <Button label="Add" variant="primary" onPress={() => void add()} />}
      <View style={styles.more}>
        <RoundButton label={empty ? "New task with details" : "Add details"} icon={PlusIcon} onPress={details} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    flex: 1,
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.card,
    paddingHorizontal: 14,
    color: color.fg,
    fontFamily: font.read,
    fontSize: 16,
  },
  more: { width: TOUCH, alignItems: "center" },
});
