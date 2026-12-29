/** Settings → Tags, the same on the desktop and the phone: what typing a name does, and the texts. Names and merging are @planner/core's rules. */
import { type Tag, findTag, normalizeTagName } from "@planner/core";
import type { TagCount } from "@planner/data";
import { nextTagTone, type Tone } from "./tones";

const counted = (n: number, one: string, many: string) => (n === 0 ? [] : [n === 1 ? `1 ${one}` : `${n} ${many}`]);
/** What has it, in words: [], ["3 tasks"], ["3 tasks", "1 routine entry"]. */
const parts = ({ tasks, entries }: TagCount) => [...counted(tasks, "task", "tasks"), ...counted(entries, "routine entry", "routine entries")];
const total = ({ tasks, entries }: TagCount) => tasks + entries;

/** Beside a tag in the list. */
export const tagUsesLabel = (uses: TagCount) => parts(uses).join(" · ") || "No tasks";

/** The box that makes a tag: nothing typed, one that's there already, or the new one. */
export type NewTag = { kind: "empty" } | { kind: "taken"; tag: Tag } | { kind: "new"; name: string; color: Tone };

export function newTag(all: Tag[], typed: string): NewTag {
  const name = normalizeTagName(typed);
  if (!name) return { kind: "empty" };
  const tag = findTag(all, name);
  return tag ? { kind: "taken", tag } : { kind: "new", name, color: nextTagTone(all.length) };
}

/** A tag's name as typed: nothing to change, another tag's (offer to merge), or a rename. */
export type TagRename<T extends Tag = Tag> = { kind: "same" } | { kind: "taken"; tag: T } | { kind: "rename"; name: string };

export function tagRename<T extends Tag>(all: T[], tag: Tag, typed: string): TagRename<T> {
  const name = normalizeTagName(typed);
  if (name === "" || name === tag.name) return { kind: "same" };
  const other = findTag(
    all.filter((t) => t.id !== tag.id),
    name,
  );
  return other ? { kind: "taken", tag: other } : { kind: "rename", name };
}

export const tagTaken = (name: string) => `There's already a tag “${name}”.`;

/** The question before deleting it. */
export function deleteTagWarning(uses: TagCount): string {
  if (total(uses) === 0) return "No task has this tag. You can undo for a few seconds afterwards.";
  const stay = uses.entries === 0 ? "the tasks themselves stay" : uses.tasks === 0 ? "the routines stay" : "the tasks and routines stay";
  return `It comes off the ${parts(uses).join(" and ")} that ${total(uses) === 1 ? "has" : "have"} it; ${stay}. You can undo for a few seconds afterwards.`;
}

export const tagDeleted = (name: string, uses: TagCount) => (total(uses) ? `Deleted “${name}” and took it off ${parts(uses).join(" and ")}.` : `Deleted “${name}”.`);

/** The question before merging `from` into `into`. */
export function mergeTagWarning(from: string, uses: TagCount, into: string): string {
  const one = total(uses) === 1;
  // One: "The task tagged…". More: "The 2 tasks and 1 routine entry tagged…".
  const which = one ? parts(uses)[0]!.slice(2) : parts(uses).join(" and ");
  const what = total(uses) === 0 ? "Nothing is tagged with it, so" : `The ${which} tagged “${from}” ${one ? "gets" : "get"} “${into}” instead, and`;
  return `${what} “${from}” is deleted. This can't be undone.`;
}

export const tagsMerged = (uses: TagCount, into: string) =>
  total(uses) ? `Merged. ${parts(uses).join(" and ")} now ${total(uses) === 1 ? "has" : "have"} “${into}”.` : `Merged into “${into}”.`;
