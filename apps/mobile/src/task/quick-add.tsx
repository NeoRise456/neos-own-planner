import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import type { LocalDate } from "@planner/core";
import { useRepos } from "@planner/data/react";
import { format, parseISO } from "date-fns";
import { act } from "@/lib/act";
import { nav } from "@/lib/nav";
import { useUi } from "@/stores/ui";
import { color, font, radius, TOUCH } from "@/theme";
import { Button, RoundButton } from "@/ui/button";
import { PlusIcon } from "@/ui/icons";

/**
 * The bar at the bottom of Todo: a title and Enter. It stays open to add several. A later day
 * gets the task; today or a past day makes it "anytime", shown today. The tag filter tags it.
 * With nothing written, + opens the full form.
 */
export function QuickAdd({ day, dayOffset, tagId }: { day: LocalDate; dayOffset: number; tagId: string | null }) {
  const repos = useRepos();
  const [draft, setDraft] = useState("");
  const empty = !draft.trim();

  async function add() {
    if (empty) return;
    const title = draft;
    setDraft("");
    const saved = await act(repos.tasks.quickAdd(title, day, tagId));
    // Refused or failed: give the words back, unless something else was typed meanwhile.
    if (!saved) setDraft((now) => now || title);
    else if (dayOffset < 0) useUi.setState({ dayOffset: 0 });
  }

  const placeholder = dayOffset > 0 ? `Add a task for ${format(parseISO(day), "EEE d MMM")}` : "Add a task";
  return (
    <View style={styles.bar}>
      <TextInput
        style={styles.input}
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={() => void add()}
        submitBehavior="submit"
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={color.placeholder}
        selectionColor={color.label}
        cursorColor={color.white}
        accessibilityLabel={placeholder}
      />
      {empty ? (
        <View style={styles.more}>
          <RoundButton label="New task with details" icon={PlusIcon} onPress={() => nav.newTask(day)} />
        </View>
      ) : (
        <Button label="Add" variant="primary" onPress={() => void add()} />
      )}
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
