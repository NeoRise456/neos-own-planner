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
  /** What it's about: "Step 4". */
  heading: string;
  /** The box: "Text". */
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

/** Pasted lines are one text. */
const oneLine = (words: string) => words.replace(/\s*\n\s*/g, " ");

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
      label={writing.heading}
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
  /** The same, at once: some keyboards say Enter twice. */
  const sent = useRef(false);
  const box = useRef<ComponentRef<typeof TextInput>>(null);

  // Once the panel is up: opening it puts away the keyboard that was there.
  useEffect(() => {
    const timer = setTimeout(() => box.current?.focus(), 260);
    return () => clearTimeout(timer);
  }, []);

  function write(next: string) {
    const line = oneLine(next);
    setWords(line);
    setError(undefined);
    onUnsaved(line.trim() && line.trim() !== value ? line : null);
  }

  /** Enter brings its own text: what was just typed may not be drawn yet. */
  async function save(typed = words) {
    if (locked || sent.current) return;
    const next = oneLine(typed).trim();
    if (!next) return setError(empty);
    if (next === value && !notice) return close();
    sent.current = true;
    setSaving(shown);
    if (!(await onSave(next))) {
      sent.current = false;
      return setSaving(null);
    }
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
        onSubmitEditing={(e) => void save(e.nativeEvent.text)}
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
