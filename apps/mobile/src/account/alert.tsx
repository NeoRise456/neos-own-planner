import { Pressable, StyleSheet, Text } from "react-native";
import { accountAlert, useAccount } from "@planner/app";
import { nav } from "@/lib/nav";
import { color, radius, text, TOUCH } from "@/theme";

/** In Todo's header: "Not connected", "Session ended", "2 refused". Nothing when all is well. */
export function AccountAlert() {
  const state = useAccount();
  const alert = accountAlert(state);
  if (!alert) return null;
  const ended = state.status === "expired";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={ended ? "Sign in again" : "Opens Settings"}
      onPress={ended ? nav.signIn : nav.settings}
      style={({ pressed }) => [styles.alert, pressed && { backgroundColor: color.lineFaint }]}
    >
      <Text style={[text.meta, { color: color.label }]}>{alert}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  alert: { minHeight: TOUCH, marginVertical: -6, marginLeft: "auto", paddingHorizontal: 12, justifyContent: "center", borderRadius: radius.card },
});
