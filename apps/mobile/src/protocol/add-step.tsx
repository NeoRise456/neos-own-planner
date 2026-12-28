import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useDraftKeeper, usePlanLock } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { useJustSent } from "@/lib/just-sent";
import { color, font, radius, TOUCH } from "@/theme";
import { Button } from "@/ui/button";
import { showMessage } from "@/ui/snackbar";

export const stepDraft = (protocolId: string) => `protocol-step:${protocolId}`;

/**
 * The box at the bottom of a protocol: a step and Enter, and it stays open for the next one. What's
 * typed is kept, so leaving or losing the connection doesn't lose it: it waits here.
 */
export function AddStep({ protocolId, autoFocus, onFocus, onBlur }: { protocolId: string; autoFocus: boolean; onFocus: () => void; onBlur: () => void }) {
  const repos = useRepos();
  const lock = usePlanLock();
  const [draft, setDraft] = useState("");
  /** The same, at once: some keyboards say Enter twice, and the second must find the box empty. */
  const words = useRef("");
  const justSent = useJustSent();
  const [focused, setFocused] = useState(false);
  const keeper = useDraftKeeper<string>(stepDraft(protocolId));
  const empty = !draft.trim();

  function put(next: string) {
    words.current = next;
    setDraft(next);
  }

  useEffect(() => {
    void act(repos.drafts.get<string>(stepDraft(protocolId))).then((kept) => {
      if (kept && !words.current) put(kept);
    });
  }, [repos, protocolId]);

  function write(next: string) {
    // Pasted lines are one step.
    const line = justSent.rest(next.replace(/\s*\n\s*/g, " "));
    put(line);
    void (line.trim() ? keeper.keep(line) : keeper.drop());
  }

  async function add() {
    const step = words.current;
    if (!step.trim()) return;
    if (lock) return showMessage(lock);
    justSent.sent(step);
    put("");
    void keeper.drop();
    // Refused or failed: give the words back, unless something else was typed meanwhile.
    if (!(await act(repos.protocols.addStep(protocolId, step))) && !words.current) {
      justSent.sent("");
      put(step);
    }
  }

  return (
    <View style={styles.bar}>
      <TextInput
        style={[styles.input, focused && { borderColor: color.muted }]}
        autoFocus={autoFocus}
        multiline
        // Losing the connection mid-word doesn't put the keyboard away.
        editable={!lock || focused || !empty}
        value={draft}
        onChangeText={write}
        onFocus={() => {
          setFocused(true);
          onFocus();
        }}
        onBlur={() => {
          setFocused(false);
          onBlur();
        }}
        onSubmitEditing={() => void add()}
        submitBehavior="submit"
        returnKeyType="done"
        placeholder="Add a step"
        placeholderTextColor={color.placeholder}
        selectionColor={color.label}
        cursorColor={color.white}
        accessibilityLabel="Add a step"
      />
      {!empty && <Button label="Add" variant="primary" disabled={!!lock} onPress={() => void add()} />}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: {
    flex: 1,
    minHeight: TOUCH,
    maxHeight: 112,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlignVertical: "center",
    color: color.fg,
    fontFamily: font.read,
    fontSize: 16,
  },
});
