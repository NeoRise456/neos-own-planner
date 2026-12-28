/**
 * Tag box (DESIGN.md "Tag box"): the chosen tags as chips, and a box that searches your tags as
 * you type. The list opens under it, inside the page. Enter takes the first row, a tap takes any;
 * **leaving the box adds nothing**. "Create …" keeps a new name, made when the task is saved.
 */
import { useMemo, useRef, useState } from "react";
import { type HostInstance, Pressable, ScrollView, StyleSheet, Text, TextInput, type TextInputInstance, View } from "react-native";
import type { Tag } from "@planner/core";
import { type FormTag, type TagOption, type Tone, addTagOption, addTypedTag, tagOptions, toneHex } from "@planner/app";
import { color, font, radius, text, TOUCH } from "@/theme";
import { CloseIcon, PlusIcon } from "@/ui/icons";
import { useHoldInSight } from "@/ui/scroll";

/** How many chosen tags it shows before "+N more". */
const CHOSEN_SHOWN = 8;

export function TagBox({
  value,
  onChange,
  known,
  label = "Tags",
  placeholder = "Add a tag",
}: {
  value: FormTag[];
  onChange: (tags: FormTag[]) => void;
  known: Tag[];
  /** Read aloud. */
  label?: string;
  placeholder?: string;
}) {
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const block = useRef<HostInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const options = useMemo(() => tagOptions(known, value, typed), [known, value, typed]);
  const showList = open && options.length > 0;
  useHoldInSight(block, open);

  const folds = value.length > CHOSEN_SHOWN + 1;
  const shown = folds && !all ? value.slice(0, CHOSEN_SHOWN) : value;

  /** Adding or removing one opens the whole list of chips, so the change is always in sight. */
  function change(next: FormTag[]) {
    setAll(true);
    onChange(next);
  }

  function pick(option: TagOption) {
    change(addTagOption(known, value, option));
    setTyped("");
  }

  function onEnter() {
    if (!typed.trim()) return input.current?.blur();
    if (options[0]) return pick(options[0]);
    const next = addTypedTag(known, value, typed);
    if (next !== value) change(next);
    setTyped("");
  }

  return (
    <View style={styles.box}>
      {value.length > 0 && (
        <View style={styles.chips}>
          {shown.map((t) => (
            <TagChip key={t.id ?? `new:${t.name}`} tag={t} isNew={!t.id} onRemove={() => change(value.filter((x) => x !== t))} />
          ))}
          {folds && (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} hitSlop={6} onPress={() => setAll(!all)} style={styles.more}>
              <Text style={[text.meta, { color: color.label }]}>{all ? "Show less" : `+${value.length - shown.length} more`}</Text>
            </Pressable>
          )}
        </View>
      )}
      <View ref={block} collapsable={false}>
        <TextInput
          ref={input}
          style={[styles.input, open && { borderColor: color.placeholder }]}
          value={typed}
          onChangeText={setTyped}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onSubmitEditing={() => onEnter()}
          submitBehavior="submit"
          returnKeyType="done"
          autoCorrect={false}
          placeholder={placeholder}
          placeholderTextColor={color.placeholder}
          selectionColor={color.label}
          cursorColor={color.white}
          accessibilityLabel={label}
          accessibilityHint="Type to search your tags"
        />
        {showList && (
          <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={styles.list} contentContainerStyle={styles.rows}>
            {options.map((o, i) => (
              <Pressable
                key={o.kind === "tag" ? o.tag.id : "create"}
                accessibilityRole="button"
                accessibilityLabel={o.kind === "tag" ? `Add ${o.tag.name}` : `Create the tag ${o.name}`}
                onPress={() => pick(o)}
                style={({ pressed }) => [styles.row, i === 0 && typed.trim() !== "" && { backgroundColor: color.fill }, pressed && { backgroundColor: color.fillPressed }]}
              >
                {o.kind === "tag" ? <Dot tone={o.tag.color} /> : <PlusIcon size={10} color={color.label} />}
                <Text style={[text.ui, styles.name]} numberOfLines={1}>
                  {o.kind === "tag" ? o.tag.name : `Create “${o.name}”`}
                </Text>
                {o.kind === "create" && <Text style={[text.meta, { color: color.label }]}>new tag</Text>}
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}

function Dot({ tone }: { tone: string }) {
  return <View style={[styles.dot, { backgroundColor: toneHex(tone as Tone) }]} />;
}

/** A tag as a chip. `isNew`: only typed so far, made when the task is saved. With `onRemove`, the whole chip takes it off. */
export function TagChip({ tag, isNew, onRemove }: { tag: Pick<Tag, "name" | "color">; isNew?: boolean; onRemove?: () => void }) {
  return (
    <Pressable
      accessibilityRole={onRemove ? "button" : undefined}
      accessibilityLabel={onRemove ? `Remove tag ${tag.name}` : tag.name}
      disabled={!onRemove}
      onPress={onRemove}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => [styles.chip, pressed && { backgroundColor: color.fillPressed }]}
    >
      <Dot tone={tag.color} />
      <Text style={[text.meta, styles.chipName]} numberOfLines={1}>
        {tag.name}
      </Text>
      {isNew && <Text style={[text.meta, { color: color.label }]}>new</Text>}
      {onRemove && <CloseIcon size={10} color={color.label} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", columnGap: 8, rowGap: 12 },
  chip: { minHeight: 36, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: radius.btn, backgroundColor: color.fill },
  chipName: { flexShrink: 1 },
  more: { minHeight: 36, justifyContent: "center", paddingHorizontal: 10 },
  dot: { width: 8, height: 8, borderRadius: 2 },
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: radius.card,
    paddingHorizontal: 14,
    color: color.fg,
    fontFamily: font.ui,
    fontSize: 14,
  },
  // Four rows and a half: the half says there's more.
  list: { maxHeight: TOUCH * 4.5, marginTop: 6, backgroundColor: color.well, borderWidth: 1, borderColor: color.line, borderRadius: radius.drop },
  rows: { padding: 4 },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, borderRadius: radius.btn },
  name: { flex: 1 },
});
