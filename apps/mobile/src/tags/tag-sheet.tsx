/** One tag's name, color, merging and deleting (a row of the desktop's `components/app/tag-manager.tsx`). */
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { TagUse } from "@planner/data";
import { tagRename, tagTaken, tagUsesLabel, type Tone, useTagLock } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { Button } from "@/ui/button";
import { Input } from "@/ui/field";
import { TrashIcon } from "@/ui/icons";
import { LockNote } from "@/ui/plan-lock";
import { Picker, useSheetClose } from "@/ui/sheet";
import { ToneField } from "@/ui/tone-field";
import { notSaved } from "@/ui/write-sheet";

interface TagProps {
  tag: TagUse;
  all: TagUse[];
  /** The name as it was being written, when it comes back to it. */
  typed?: string;
  /** Asks to merge it into that one, or into which (none given). */
  onMerge: (into?: TagUse) => void;
  onDelete: () => void;
}

export function TagSheet({ onClosed, onKeep, ...tag }: TagProps & { onClosed: () => void; onKeep: (typed: string) => void }) {
  /** A new name nobody saved. */
  const unsaved = useRef<string | null>(tag.typed ?? null);
  return (
    <Picker
      label="Tag"
      onClosed={() => {
        onClosed();
        if (unsaved.current !== null) notSaved(unsaved.current, onKeep);
      }}
    >
      <Body {...tag} onUnsaved={(typed) => (unsaved.current = typed)} />
    </Picker>
  );
}

function Body({ tag, all, typed, onMerge, onDelete, onUnsaved }: TagProps & { onUnsaved: (typed: string | null) => void }) {
  const { tags } = useRepos();
  const close = useSheetClose();
  const [name, setName] = useState(typed ?? tag.name);
  const next = tagRename(all, tag, name);
  const [saving, setSaving] = useState(false);
  /** Merging and deleting wait for a connection. */
  const lock = useTagLock();
  const locked = lock !== null;

  function write(words: string) {
    setName(words);
    onUnsaved(tagRename(all, tag, words).kind === "same" ? null : words);
  }

  /** Enter brings its own text: what was just typed may not be drawn yet. */
  async function save(typed = name) {
    const next = tagRename(all, tag, typed);
    if (next.kind === "same") write(tag.name);
    if (next.kind !== "rename" || saving) return;
    setSaving(true);
    if (!(await act(tags.rename(tag.id, next.name)))) return setSaving(false);
    onUnsaved(null);
    close();
  }

  /** Something else is decided about it: the name half written goes. */
  function leaveFor(then: () => void) {
    onUnsaved(null);
    close(then);
  }

  return (
    <View style={styles.body}>
      <View style={styles.name}>
        <Input
          label="Name"
          error={next.kind === "taken" ? tagTaken(next.tag.name) : undefined}
          help={tagUsesLabel(tag.uses)}
          value={name}
          onChangeText={write}
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={(e) => void save(e.nativeEvent.text)}
        />
        {next.kind === "rename" && <Button variant="primary" label="Save name" disabled={saving} onPress={() => void save()} />}
        {next.kind === "taken" && (
          <>
            <Button label={`Merge into “${next.tag.name}”`} disabled={locked} onPress={() => leaveFor(() => onMerge(next.tag))} />
            <Button variant="ghost" label={`Keep “${tag.name}”`} onPress={() => write(tag.name)} />
          </>
        )}
      </View>
      <ToneField label="Color" value={tag.color as Tone} onChange={(tone) => void act(tags.recolor(tag.id, tone))} />
      <View style={styles.rest}>
        <LockNote lock={lock} />
        <Button label="Merge into another tag" disabled={locked || all.length < 2} onPress={() => leaveFor(() => onMerge())} />
        <Button variant="danger" icon={TrashIcon} label="Delete tag" disabled={locked} onPress={() => leaveFor(onDelete)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 24 },
  name: { gap: 8 },
  rest: { gap: 8 },
});
