/**
 * What both apps' tag boxes do (DESIGN.md "Tag box"): the list for what was typed, and what
 * picking one adds. Which tags match is @planner/core's (`searchTags`).
 */
import { type Tag, findTag, normalizeTagName, searchTags } from "@planner/core";
import type { TagRef } from "@planner/data";
import { nextTagTone } from "./tones";

/** A tag in a form: an existing one (id), or a name to create on save. */
export type FormTag = { id?: string; name: string; color: string };

export const toTagRefs = (tags: FormTag[]): TagRef[] => tags.map((t) => (t.id ? { id: t.id } : { name: t.name, color: t.color }));

/** Without the ones deleted since they were chosen. */
export const stillThere = (known: Tag[], tags: FormTag[]): FormTag[] => tags.filter((t) => !t.id || known.some((k) => k.id === t.id));

export type TagOption = { kind: "tag"; tag: Tag } | { kind: "create"; name: string };

const isChosen = (chosen: FormTag[], t: Pick<FormTag, "id" | "name">) =>
  chosen.some((v) => (t.id && v.id === t.id) || v.name.toLocaleLowerCase() === t.name.toLocaleLowerCase());

/** The list: the matches not chosen yet, best first, then "Create …" when no tag has exactly that name. */
export function tagOptions(known: Tag[], chosen: FormTag[], text: string): TagOption[] {
  const { matches, create } = searchTags(known, text);
  const out: TagOption[] = matches.filter((t) => !isChosen(chosen, t)).map((tag) => ({ kind: "tag", tag }));
  if (create && !isChosen(chosen, { name: create })) out.push({ kind: "create", name: create });
  return out;
}

const existing = ({ id, name, color }: Tag): FormTag => ({ id, name, color });
/** The next color in turn, counting the new ones not saved yet. */
const fresh = (known: Tag[], chosen: FormTag[], name: string): FormTag => ({
  name,
  color: nextTagTone(known.length + chosen.filter((t) => !t.id).length),
});

/** The chosen tags with that option added. */
export function addTagOption(known: Tag[], chosen: FormTag[], option: TagOption): FormTag[] {
  return [...chosen, option.kind === "tag" ? existing(option.tag) : fresh(known, chosen, option.name)];
}

/** Enter with nothing in the list: that exact name, never a partial match. Already chosen or empty: no change. */
export function addTypedTag(known: Tag[], chosen: FormTag[], text: string): FormTag[] {
  const name = normalizeTagName(text);
  if (!name || isChosen(chosen, { name })) return chosen;
  const tag = findTag(known, name);
  return [...chosen, tag ? existing(tag) : fresh(known, chosen, name)];
}
