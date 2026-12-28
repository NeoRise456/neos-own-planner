import { type ComponentType, useContext, useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, font } from "@/theme";
import { CalendarIcon, type IconProps, ProtocolsIcon, RoutinesIcon, TodoIcon } from "./icons";
import { OnTop } from "./overlay";

/** Without the phone's own bar under it. */
export const TAB_BAR = 56;

const TABS: Record<string, { label: string; icon: ComponentType<IconProps> }> = {
  index: { label: "Todo", icon: TodoIcon },
  calendar: { label: "Calendar", icon: CalendarIcon },
  routines: { label: "Routines", icon: RoutinesIcon },
  protocols: { label: "Protocols", icon: ProtocolsIcon },
};

/** Typing in the section on screen. The keyboard of a form over it changes nothing here. */
function useTyping(): boolean {
  const onTop = useContext(OnTop);
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!onTop) return;
    const subs = [Keyboard.addListener("keyboardDidShow", () => setTyping(true)), Keyboard.addListener("keyboardDidHide", () => setTyping(false))];
    return () => {
      subs.forEach((s) => s.remove());
      setTyping(false);
    };
  }, [onTop]);
  return typing;
}

/** The sections at the bottom (DESIGN.md "Tab bar"). It leaves its room while something is being typed. */
export function TabBar({ routes, index, go }: { routes: readonly { key: string; name: string }[]; index: number; go: (routeKey: string) => void }) {
  const insets = useSafeAreaInsets();
  if (useTyping()) return null;
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
      {routes.map((route, i) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const on = i === index;
        const ink = on ? color.white : color.label;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tab.label}
            onPress={() => !on && go(route.key)}
            style={({ pressed }) => [styles.tab, pressed && { backgroundColor: color.lineFaint }]}
          >
            <tab.icon color={ink} size={20} />
            <Text style={[styles.label, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: 1, borderTopColor: color.lineSoft, backgroundColor: color.bg },
  tab: { flex: 1, height: TAB_BAR, alignItems: "center", justifyContent: "center", gap: 5 },
  label: { fontFamily: font.ui, fontSize: 11, lineHeight: 14, includeFontPadding: false },
});
