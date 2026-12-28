import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Tag } from "@planner/core";
import { type Tone, toneHex } from "@planner/app";
import { color, radius, text } from "@/theme";

/** The tags of the day's tasks, in one line that scrolls. One at a time; tapping it again shows everything. */
export function TagFilter({ tags, selected, onSelect }: { tags: Tag[]; selected: string | null; onSelect: (id: string | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.line} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
      {tags.map((tag) => {
        const on = tag.id === selected;
        return (
          <Pressable
            key={tag.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Only ${tag.name}`}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onSelect(on ? null : tag.id)}
            style={({ pressed }) => [styles.chip, pressed && { backgroundColor: color.fillPressed }, on && { backgroundColor: color.white }]}
          >
            <View style={[styles.dot, { backgroundColor: toneHex(tag.color as Tone) }]} />
            <Text style={[text.meta, on && { color: color.bg }]}>{tag.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  line: { flexGrow: 0, marginHorizontal: -20 },
  chips: { gap: 8, paddingHorizontal: 20, paddingVertical: 6 },
  chip: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, borderRadius: radius.btn, backgroundColor: color.fill },
  dot: { width: 8, height: 8, borderRadius: 2 },
});
