/** Settings → Tags, the same on the desktop and the phone: what typing a name does, and the texts. Names and merging are @planner/core's rules. */
import { type Tag, findTag, normalizeTagName } from "@planner/core";
import { nextTagTone, type Tone } from "./tones";

export const tagTasksLabel = (n: number) => (n === 0 ? "No tasks" : n === 1 ? "1 task" : `${n} tasks`);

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
export function deleteTagWarning(uses: number): string {
  if (uses === 0) return "No task has this tag. You can undo for a few seconds afterwards.";
  const one = uses === 1;
  return `It comes off ${one ? "the 1 task" : `the ${uses} tasks`} that ${one ? "has" : "have"} it; the tasks themselves stay. You can undo for a few seconds afterwards.`;
}

export const tagDeleted = (name: string, tasks: number) => (tasks ? `Deleted “${name}” and took it off ${tagTasksLabel(tasks).toLowerCase()}.` : `Deleted “${name}”.`);

/** The question before merging `from` into `into`. */
export function mergeTagWarning(from: string, uses: number, into: string): string {
  const what =
    uses === 0 ? "Nothing is tagged with it, so" : uses === 1 ? `The task tagged “${from}” gets “${into}” instead, and` : `The ${uses} tasks tagged “${from}” get “${into}” instead, and`;
  return `${what} “${from}” is deleted. This can't be undone.`;
}

export const tagsMerged = (tasks: number, into: string) => (tasks ? `Merged. ${tagTasksLabel(tasks)} now ${tasks === 1 ? "has" : "have"} “${into}”.` : `Merged into “${into}”.`);
