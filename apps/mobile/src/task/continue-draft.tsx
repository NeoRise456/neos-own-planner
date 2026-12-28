/** The app was closed with a task half written: offers it, once, when Todo opens. Closing the question leaves it for the next time. */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRepos } from "@planner/data/react";
import { usePathname } from "expo-router";
import { act } from "@/lib/act";
import { nav } from "@/lib/nav";
import { text } from "@/theme";
import { Button } from "@/ui/button";
import { Picker, useSheetClose } from "@/ui/sheet";
import { type KeptForm, TASK_FORM } from "./kept-form";

export function ContinueDraft() {
  const { drafts } = useRepos();
  const [kept, setKept] = useState<KeptForm | null>(null);
  const onTodo = usePathname() === "/";

  // Only what was there when the app opened: from then on the form has it.
  useEffect(() => {
    void act(drafts.get<KeptForm>(TASK_FORM)).then((found) => setKept(found ?? null));
  }, [drafts]);

  if (!kept || !onTodo) return null;
  return (
    <Picker label="Not saved yet" onClosed={() => setKept(null)}>
      <Question kept={kept} />
    </Picker>
  );
}

function Question({ kept }: { kept: KeptForm }) {
  const { drafts } = useRepos();
  const close = useSheetClose();
  const title = kept.draft.title.trim();
  const what = title ? `“${title}”` : kept.id ? "your changes" : "your new task";
  return (
    <View style={styles.question}>
      <Text style={text.body} numberOfLines={4}>
        Continue writing {what}?
      </Text>
      <View style={styles.pair}>
        <Button grow variant="danger" label="Discard" onPress={() => close(() => void act(drafts.clear(TASK_FORM)))} />
        <Button grow variant="primary" label="Continue" onPress={() => close(() => nav.continueForm(kept.id, kept.day))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  question: { gap: 20 },
  pair: { flexDirection: "row", gap: 12 },
});
