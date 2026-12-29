import { StyleSheet, Text } from "react-native";
import { usePlanLock } from "@planner/app";
import { color, radius, text } from "@/theme";

/**
 * Why routines and protocols can't be edited now (signed in, not connected). Nothing while they can.
 * What it's about is disabled (`usePlanLock() !== null`), never hidden.
 */
export function PlanLockNote() {
  return <LockNote lock={usePlanLock()} />;
}

/** The same line for another lock (Tags). */
export function LockNote({ lock }: { lock: string | null }) {
  if (!lock) return null;
  return (
    <Text accessibilityLiveRegion="polite" style={[text.meta, styles.note]}>
      {lock}
    </Text>
  );
}

const styles = StyleSheet.create({
  note: { lineHeight: 18, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radius.card, backgroundColor: color.well },
});
