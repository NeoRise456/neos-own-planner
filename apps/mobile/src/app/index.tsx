/** Step 8.0's screen: proves the database, the shared rules and the theme. Step 8.2 replaces it with Todo. */
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from "react-native";
import { todayOf } from "@planner/core";
import { useClock } from "@planner/app";
import { useData, useLive } from "@planner/data/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, font, radius, text, TOUCH } from "@/theme";
import { Button } from "@/ui/button";
import { Check } from "@/ui/check";

export default function Home() {
  const insets = useSafeAreaInsets();
  const { repos, unavailable } = useData();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const today = todayOf(useClock());
  const tasks = useLive(repos ? repos.tasks.aroundDay(today) : null);

  const run = (action: Promise<unknown>) =>
    action.then(
      () => setError(""),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  const add = () => {
    if (!repos || !title.trim()) return;
    void run(repos.tasks.quickAdd(title));
    setTitle("");
  };

  const problem = unavailable ?? tasks.error?.message ?? error;
  return (
    // Its "padding" replaces the bottom padding of its own style, so the screen's goes inside.
    <KeyboardAvoidingView behavior="padding" style={styles.keyboard} keyboardVerticalOffset={-insets.bottom}>
      <View style={[styles.screen, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 8 }]}>
      <Text style={text.label}>{today}</Text>
      <Text style={text.title}>Todo</Text>
      <Text style={text.meta}>{`${tasks.data.length} tasks on this phone`}</Text>
      {!!problem && <Text style={[text.ui, { color: color.error }]}>{problem}</Text>}
      <FlatList
        style={styles.list}
        data={tasks.data}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Check
              checked={!!item.doneAt}
              label={item.title}
              onPress={() => repos && void run(item.doneAt ? repos.tasks.untick(item) : repos.tasks.tick(item))}
            />
            <Text style={[text.body, styles.rowTitle, !!item.doneAt && styles.done]}>{item.title}</Text>
          </View>
        )}
      />
      <View style={styles.add}>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={add}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder="Add a task"
          placeholderTextColor={color.placeholder}
          selectionColor={color.white}
          accessibilityLabel="Add a task"
        />
        <Button label="Add" variant="primary" onPress={add} disabled={!title.trim()} />
      </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboard: { flex: 1, backgroundColor: color.bg },
  screen: { flex: 1, paddingHorizontal: 16, gap: 6 },
  list: { flex: 1, marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", minHeight: TOUCH + 8, borderBottomWidth: 1, borderBottomColor: color.lineFaint },
  rowTitle: { flex: 1 },
  done: { color: color.disabled, textDecorationLine: "line-through" },
  add: { flexDirection: "row", gap: 8, alignItems: "center" },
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
});
