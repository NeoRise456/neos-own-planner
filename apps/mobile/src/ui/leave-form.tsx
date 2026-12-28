/** Leaving a form with something written in it asks first, Android's Back included. */
import { type ReactNode, useCallback, useState } from "react";
import { BackHandler, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { goBack } from "@/lib/nav";
import { text } from "@/theme";
import { Button } from "./button";
import { Picker, useSheetClose } from "./sheet";

/** `close` goes on the form's ✕; draw `asking` inside the form. `question`: "Leave without saving your changes?" */
export function useLeaveForm(changed: boolean, question: string): { close: () => void; asking: ReactNode } {
  const [leaving, setLeaving] = useState(false);
  const close = useCallback(() => (changed ? setLeaving(true) : goBack()), [changed]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [close]),
  );
  const asking = leaving && (
    <Picker label="Unsaved changes" onClosed={() => setLeaving(false)}>
      <Discard question={question} />
    </Picker>
  );
  return { close, asking };
}

function Discard({ question }: { question: string }) {
  const close = useSheetClose();
  return (
    <View style={styles.discard}>
      <Text style={text.body}>{question}</Text>
      <View style={styles.pair}>
        <Button grow variant="danger" label="Discard" onPress={() => close(goBack)} />
        <Button grow label="Keep editing" onPress={() => close()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  discard: { gap: 20 },
  pair: { flexDirection: "row", gap: 12 },
});
