import { StyleSheet, Text, View } from "react-native";
import { color, text } from "@/theme";
import { Button } from "./button";
import { TrashIcon } from "./icons";
import { Picker, useSheetClose } from "./sheet";

export interface Question {
  title: string;
  body: string;
  /** What the button that does it says. */
  confirm: string;
  cancel?: string;
  /** "danger" for deleting; "primary" for a big step that loses nothing. */
  variant?: "danger" | "primary";
  onConfirm: () => void;
}

/** A yes or no question (the desktop's `ConfirmDialog`). Draw it while it's being asked; it's done in `onClosed`. */
export function Confirm({ onClosed, ...question }: Question & { onClosed: () => void }) {
  return (
    <Picker label={question.title} onClosed={onClosed}>
      <Answer {...question} />
    </Picker>
  );
}

function Answer({ body, confirm, cancel = "Keep it", variant = "danger", onConfirm }: Question) {
  const close = useSheetClose();
  return (
    <View style={styles.body}>
      <Text style={[text.body, { color: color.secondary }]}>{body}</Text>
      <Button variant={variant} icon={variant === "danger" ? TrashIcon : undefined} label={confirm} onPress={() => close(onConfirm)} />
      <Button variant="ghost" label={cancel} onPress={() => close()} />
    </View>
  );
}

const styles = StyleSheet.create({ body: { gap: 12 } });
