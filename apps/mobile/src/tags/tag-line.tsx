import { Pressable, StyleSheet, Text, View } from "react-native";
import type { TagUse } from "@planner/data";
import { tagTasksLabel, type Tone, toneHex } from "@planner/app";
import { color, radius, text, TOUCH } from "@/theme";

/** A tag in a list: its color, its name and how many tasks have it. */
export function TagLine({ tag, hint, onPress }: { tag: TagUse; /** What tapping it does, read aloud. */ hint: string; onPress: () => void }) {
  const tasks = tagTasksLabel(tag.uses);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tag.name}, ${tasks}`}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.fill }]}
    >
      <View style={[styles.tone, { backgroundColor: toneHex(tag.color as Tone) }]} />
      <Text style={[text.ui, styles.name]} numberOfLines={2}>
        {tag.name}
      </Text>
      <Text style={[text.meta, { color: color.label }]}>{tasks}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Its words line up with the page; the pressed color goes past them.
  row: { minHeight: TOUCH + 4, flexDirection: "row", alignItems: "center", gap: 12, marginHorizontal: -10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.btn },
  tone: { width: 16, height: 16, borderRadius: radius.chip },
  name: { flex: 1 },
});
