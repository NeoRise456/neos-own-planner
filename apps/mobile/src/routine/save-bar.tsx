import type { ComponentType } from "react";
import { StyleSheet, Text, View } from "react-native";
import { usePlanLock } from "@planner/app";
import { color, radius, text } from "@/theme";
import { Button } from "@/ui/button";
import type { IconProps } from "@/ui/icons";
import { PlanLockNote } from "@/ui/plan-lock";

/**
 * The button that saves a routine's form, with why it can't right above it, always in sight: no
 * connection (it works again when it's back), or the routine was deleted meanwhile (`gone`).
 */
export function SaveBar({ label, icon, gone, saving, onPress }: { label: string; icon?: ComponentType<IconProps>; gone?: boolean; saving: boolean; onPress: () => void }) {
  const locked = usePlanLock() !== null;
  return (
    <View style={styles.bar}>
      {gone ? (
        <Text accessibilityLiveRegion="polite" style={[text.meta, styles.gone]}>
          This routine was deleted, here or on another device. There's nothing to save this in.
        </Text>
      ) : (
        <PlanLockNote />
      )}
      <Button variant="primary" icon={icon} label={label} disabled={locked || gone || saving} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, gap: 8 },
  gone: { lineHeight: 18, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.card, backgroundColor: color.well, color: color.error },
});
