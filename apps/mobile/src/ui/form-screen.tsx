/**
 * A full-screen form: ✕ and its title at the top, the fields scrolling, and its actions fixed at
 * the bottom, above the keyboard. The field being written stays in sight.
 */
import type { ReactNode } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, font, text, TOUCH } from "@/theme";
import { RoundButton } from "./button";
import { CloseIcon } from "./icons";
import { FormScroll } from "./scroll";

export function FormScreen({ title, onClose, actions, children }: { title: string; onClose: () => void; actions?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen} keyboardVerticalOffset={-insets.bottom}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <RoundButton plain label="Close" icon={CloseIcon} onPress={onClose} />
        <Text style={[text.body, styles.title]} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
      </View>
      <FormScroll style={styles.fill} contentContainerStyle={styles.content}>
        {children}
      </FormScroll>
      {actions && <View style={[styles.actions, { paddingBottom: insets.bottom + 8 }]}>{actions}</View>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 },
  // 9 = the ✕ hangs into the margin, so its lines start with the fields.
  top: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, paddingBottom: 8, minHeight: TOUCH },
  title: { flex: 1, fontFamily: font.readHeavy, fontSize: 18, color: color.white },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 20 },
  actions: { flexDirection: "row", paddingHorizontal: 20, paddingTop: 8, borderTopWidth: 1, borderTopColor: color.lineFaint, backgroundColor: color.bg },
});
