import { StyleSheet, Text, View } from "react-native";
import { color, text } from "@/theme";
import { Button, RoundButton } from "@/ui/button";
import { ChevronDownIcon, ChevronUpIcon } from "@/ui/icons";

/** While a step is being moved, in the place of the add box. */
export function MoveBar({ at, count, locked, onPut, onPlace, onCancel }: { at: number; count: number; locked: boolean; onPut: (index: number) => void; onPlace: () => void; onCancel: () => void }) {
  return (
    <View style={styles.bar}>
      <Text accessibilityLiveRegion="polite" style={[text.meta, styles.hint]}>
        {`Step ${at + 1} of ${count}. Tap where it goes, or use the arrows.`}
      </Text>
      <View style={styles.row}>
        <RoundButton label="Move up" icon={ChevronUpIcon} disabled={at === 0} onPress={() => onPut(at - 1)} />
        <RoundButton label="Move down" icon={ChevronDownIcon} disabled={at === count - 1} onPress={() => onPut(at + 1)} />
        <View style={styles.answer}>
          <Button grow variant="ghost" label="Cancel" onPress={onCancel} />
          <Button grow variant="primary" label="Done" disabled={locked} onPress={onPlace} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, gap: 6 },
  hint: { color: color.label, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  answer: { flex: 1, flexDirection: "row", gap: 8 },
});
