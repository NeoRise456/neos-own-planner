/** One text to write or change, in a panel over the screen: a title, a step. */
import { type ComponentRef, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, type TextInput, View } from "react-native";
import { usePlanLock } from "@planner/app";
import { color, text } from "@/theme";
import { Button } from "./button";
import { Input } from "./field";
import { PlanLockNote } from "./plan-lock";
import { Picker, useSheetClose } from "./sheet";
import { showMessage } from "./snackbar";

interface Writing {
  label: string;
  /** What it says now. */
  value: string;
  /** Said when it's left empty. */
  empty: string;
  /** Already written before, when it comes back to it. */
  typed?: string;
  /** Something to know before saving. */
  notice?: string;
  submit?: string;
  title?: boolean;
  /** True once it's saved: it closes. */
  onSave: (text: string) => Promise<boolean>;
}

/** Closed with something written: it isn't saved, and one tap returns to it (`onKeep`). */
export function notSaved(typed: string, onKeep: (typed: string) => void) {
  showMessage("Not saved.", { label: "Keep writing", onPress: () => onKeep(typed) });
}

/**
 * Draw it while it's open. Part of a routine or a protocol: Save waits for the connection, and the words stay.
 * `onKeep` opens it again with what was written.
 */
export function WriteSheet({ onClosed, onKeep, ...writing }: Writing & { onClosed: () => void; onKeep: (typed: string) => void }) {
  /** What would be lost by closing it. */
  const unsaved = useRef<string | null>(writing.typed ?? null);
  return (
    <Picker
      label={writing.label}
      onClosed={() => {
        onClosed();
        if (unsaved.current !== null) notSaved(unsaved.current, onKeep);
      }}
    >
      <Body {...writing} onUnsaved={(typed) => (unsaved.current = typed)} />
    </Picker>
  );
}

function Body({ label, value, empty, typed, notice, submit = "Save", title, onSave, onUnsaved }: Writing & { onUnsaved: (typed: string | null) => void }) {
  const close = useSheetClose();
  const locked = usePlanLock() !== null;
  const [words, setWords] = useState(typed ?? value);
  const [error, setError] = useState<string>();
  /** What it said when it was saved: the change arriving under it doesn't redraw it while it leaves. */
  const [saving, setSaving] = useState<{ notice?: string; submit: string } | null>(null);
  const shown = saving ?? { notice, submit };
  const box = useRef<ComponentRef<typeof TextInput>>(null);

  // Once the panel is up: opening it puts away the keyboard that was there.
  useEffect(() => {
    const timer = setTimeout(() => box.current?.focus(), 260);
    return () => clearTimeout(timer);
  }, []);

  function write(next: string) {
    const line = next.replace(/\s*\n\s*/g, " ");
    setWords(line);
    setError(undefined);
    onUnsaved(line.trim() && line.trim() !== value ? line : null);
  }

  async function save() {
    if (locked || saving) return;
    const next = words.trim();
    if (!next) return setError(empty);
    if (next === value && !notice) return close();
    setSaving(shown);
    if (!(await onSave(next))) return setSaving(null);
    onUnsaved(null);
    close();
  }

  return (
    <View style={styles.body}>
      <Input
        ref={box}
        label={label}
        error={error}
        value={words}
        onChangeText={write}
        multiline
        title={title}
        style={styles.words}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => void save()}
      />
      {!!shown.notice && (
        <Text accessibilityLiveRegion="polite" style={[text.meta, styles.notice]}>
          {shown.notice}
        </Text>
      )}
      <PlanLockNote />
      <Button variant="primary" label={shown.submit} disabled={locked || !!saving} onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 16 },
  words: { minHeight: 72, maxHeight: 180 },
  notice: { color: color.error, lineHeight: 18 },
});
