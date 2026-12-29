/** Settings → Tags (the desktop's `components/app/tag-manager.tsx`): every tag with how many tasks and routine entries have it, and a box to make one. */
import { useState } from "react";
import { KeyboardAvoidingView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { deleteTagWarning, mergeTagWarning, newTag, tagDeleted, tagsMerged, tagTaken, useTagLock } from "@planner/app";
import type { TagUse } from "@planner/data";
import { useLive, useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { useJustSent } from "@/lib/just-sent";
import { goBack } from "@/lib/nav";
import { TagLine } from "@/tags/tag-line";
import { TagSheet } from "@/tags/tag-sheet";
import { color, text } from "@/theme";
import { EmptyState, Loader } from "@/ui/bits";
import { Button, RoundButton } from "@/ui/button";
import { Confirm } from "@/ui/confirm";
import { Input } from "@/ui/field";
import { ChevronLeftIcon, PlusIcon } from "@/ui/icons";
import { LockNote } from "@/ui/plan-lock";
import { FormScroll } from "@/ui/scroll";
import { Picker, useSheetClose } from "@/ui/sheet";
import { showMessage } from "@/ui/snackbar";

/** What's open about a tag, as it was when it was tapped. */
type Open =
  | { kind: "edit"; tag: TagUse; typed?: string }
  | { kind: "into"; tag: TagUse }
  | { kind: "merge"; tag: TagUse; into: TagUse }
  | { kind: "delete"; tag: TagUse }
  | null;

export default function Tags() {
  const insets = useSafeAreaInsets();
  const repos = useRepos();
  const { data: tags, isLoading, error } = useLive(repos.tags.withUses());
  const [open, setOpen] = useState<Open>(null);
  const closed = () => setOpen(null);
  const lock = useTagLock();
  /** As it is now; as it was once it's gone (while its panel leaves). */
  const tag = open && (tags.find((t) => t.id === open.tag.id) ?? open.tag);

  async function remove(gone: TagUse) {
    const removed = await act(repos.tags.remove(gone.id));
    if (removed) showMessage(tagDeleted(gone.name, { tasks: removed.from.length, entries: removed.entries.length }), { label: "Undo", onPress: () => void act(repos.tags.restore(removed)) });
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <RoundButton plain label="Back" icon={ChevronLeftIcon} onPress={goBack} />
        <Text style={text.title} accessibilityRole="header">
          Tags
        </Text>
      </View>
      <FormScroll style={styles.fill} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <NewTag tags={tags} ready={!isLoading && !error} />
        {tags.length > 0 && <LockNote lock={lock} />}
        {error ? (
          <EmptyState glyph="Db" title="The tags couldn't be read" body={error.message} />
        ) : isLoading ? (
          <Loader label="Loading tags" />
        ) : tags.length === 0 ? (
          <Text style={[text.meta, styles.note]}>No tags yet. Tags you add to tasks show up here, or make one above.</Text>
        ) : (
          <View>
            {tags.map((t) => (
              <TagLine key={t.id} tag={t} hint="Rename, recolor, merge or delete" onPress={() => setOpen({ kind: "edit", tag: t })} />
            ))}
          </View>
        )}
      </FormScroll>

      {open?.kind === "edit" && tag && (
        <TagSheet
          tag={tag}
          all={tags}
          typed={open.typed}
          onMerge={(into) => setOpen(into ? { kind: "merge", tag, into } : { kind: "into", tag })}
          onDelete={() => setOpen({ kind: "delete", tag })}
          onClosed={closed}
          onKeep={(typed) => setOpen({ kind: "edit", tag, typed })}
        />
      )}
      {open?.kind === "into" && tag && (
        <Picker label={`Merge “${tag.name}” into`} onClosed={closed}>
          <Into tags={tags.filter((t) => t.id !== tag.id)} onPick={(into) => setOpen({ kind: "merge", tag, into })} />
        </Picker>
      )}
      {open?.kind === "merge" && tag && (
        <Confirm
          variant="primary"
          title={`Merge “${tag.name}” into “${open.into.name}”?`}
          body={mergeTagWarning(tag.name, tag.uses, open.into.name)}
          confirm="Merge"
          cancel="Cancel"
          onConfirm={() => void act(repos.tags.merge(tag.id, open.into.id), (n) => showMessage(tagsMerged(n, open.into.name)))}
          onClosed={closed}
        />
      )}
      {open?.kind === "delete" && tag && (
        <Confirm title={`Delete “${tag.name}”?`} body={deleteTagWarning(tag.uses)} confirm="Delete tag" onConfirm={() => void remove(tag)} onClosed={closed} />
      )}
    </KeyboardAvoidingView>
  );
}

/** A tag made ahead of time. It stays open to make several. */
function NewTag({ tags, ready }: { tags: TagUse[]; ready: boolean }) {
  const repos = useRepos();
  const [name, setName] = useState("");
  const justSent = useJustSent();

  /** Enter brings its own text: what was just typed may not be drawn yet. */
  async function add(words = name) {
    const typed = justSent.rest(words);
    const next = newTag(tags, typed);
    if (!ready || next.kind === "empty") return;
    if (next.kind === "taken") return showMessage(tagTaken(next.tag.name));
    justSent.sent(typed);
    setName("");
    // Refused or failed: give the words back, unless something else was typed meanwhile.
    if (!(await act(repos.tags.ensure(next.name, next.color)))) {
      justSent.sent("");
      setName((now) => now || typed);
    }
  }

  return (
    <View style={styles.new}>
      <View style={styles.fill}>
        <Input label="New tag name" value={name} onChangeText={(words) => setName(justSent.rest(words))} autoCorrect={false} returnKeyType="done" submitBehavior="submit" onSubmitEditing={(e) => void add(e.nativeEvent.text)} />
      </View>
      <Button icon={PlusIcon} label="Add tag" disabled={!ready || !name.trim()} onPress={() => void add()} />
    </View>
  );
}

function Into({ tags, onPick }: { tags: TagUse[]; onPick: (tag: TagUse) => void }) {
  const close = useSheetClose();
  return (
    <View>
      {tags.map((t) => (
        <TagLine key={t.id} tag={t} hint="Merges into it, after asking" onPress={() => close(() => onPick(t))} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 20, paddingBottom: 12 },
  content: { paddingHorizontal: 20, paddingTop: 8, gap: 20 },
  new: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  note: { color: color.label, lineHeight: 18 },
});
