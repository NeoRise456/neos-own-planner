import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { color, TOUCH } from "@/theme";

/** The task's round check: a small circle inside a full touch target. */
export function Check({ checked, onPress, label, tone = color.white }: { checked: boolean; onPress: () => void; label: string; tone?: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} onPress={onPress} style={styles.target}>
      <View style={[styles.circle, checked ? { backgroundColor: tone, borderColor: tone } : { borderColor: color.placeholder }]}>
        {checked && (
          <Svg width={12} height={12} viewBox="0 0 12 12">
            <Path d="M2 6.5 L5 9.5 L10 3" stroke={color.onTone} strokeWidth={2} fill="none" />
          </Svg>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  circle: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
