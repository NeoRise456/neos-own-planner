/**
 * Short messages at the bottom (the desktop's toasts), one at a time: a new one replaces the
 * last. Above every screen, the add bar, the tab bar and the keyboard.
 *
 *   showMessage("Saved.")
 *   showMessage("Cancelled “Run”.", { label: "Undo", onPress })
 *   showMessage("Task deleted.", { label: "Undo", onPress }, { key: "deleted", many: (n) => `${n} tasks deleted.` })
 */
import { useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text } from "react-native";
import { useSegments } from "expo-router";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { create } from "zustand";
import { color, radius, text, TOUCH } from "@/theme";
import { TAB_BAR } from "./tab-bar";

export interface MessageAction {
  label: string;
  onPress: () => void;
}

/** Messages of the same kind in a row become one ("2 tasks deleted"), and its action does them all. */
export interface MessageGroup {
  key: string;
  many: (n: number) => string;
}

interface Message {
  id: number;
  text: string;
  action?: MessageAction;
  group?: MessageGroup;
  count: number;
}

const useMessage = create<{ message: Message | null }>(() => ({ message: null }));
let seq = 0;

export function showMessage(body: string, action?: MessageAction, group?: MessageGroup) {
  const before = useMessage.getState().message;
  const id = ++seq;
  if (!group || !action || !before?.action || before.group?.key !== group.key) {
    return useMessage.setState({ message: { id, text: body, action, group, count: 1 } });
  }
  const count = before.count + 1;
  const undoBefore = before.action.onPress;
  const both = () => {
    action.onPress();
    undoBefore();
  };
  useMessage.setState({ message: { id, text: group.many(count), action: { ...action, onPress: both }, group, count } });
}

function dismiss(id: number) {
  if (useMessage.getState().message?.id === id) useMessage.setState({ message: null });
}

function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const subs = [
      Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height)),
      Keyboard.addListener("keyboardDidHide", () => setHeight(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return height;
}

/** Once, in the root layout, after the screens. */
export function Snackbar() {
  const message = useMessage((s) => s.message);
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const [first] = useSegments();
  const tabs = first === "(tabs)" && keyboard === 0 ? TAB_BAR : 0;

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => dismiss(message.id), message.action ? 6000 : 4000);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  return (
    <Animated.View
      key={message.id}
      entering={FadeInDown.duration(200)}
      exiting={FadeOut.duration(150)}
      accessibilityLiveRegion="polite"
      style={[styles.bar, { bottom: insets.bottom + keyboard + tabs + TOUCH + 24 }]}
    >
      <Text style={[text.ui, styles.text]} numberOfLines={2}>{message.text}</Text>
      {message.action && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            message.action!.onPress();
            dismiss(message.id);
          }}
          style={({ pressed }) => [styles.action, pressed && { backgroundColor: color.fillPressed }]}
        >
          <Text style={[text.ui, { color: color.white }]}>{message.action.label}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 16,
    right: 16,
    minHeight: TOUCH,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: color.fill,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.card,
  },
  text: { flex: 1, paddingVertical: 12, paddingHorizontal: 14 },
  action: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", borderRadius: radius.card },
});
