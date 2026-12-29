import type { Tag } from "@planner/core";
import { expect, test } from "vitest";
import { deleteTagWarning, mergeTagWarning, newTag, nextTagTone, tagDeleted, tagRename, tagsMerged, tagUsesLabel } from "../src/index";

const uni: Tag = { id: "t1", name: "Uni", color: "sky" };
const home: Tag = { id: "t2", name: "Home", color: "sand" };
const all = [home, uni];

test("a new tag: nothing typed, one that's there, or a new one with the next color", () => {
  expect(newTag(all, "  ")).toEqual({ kind: "empty" });
  expect(newTag(all, " uni ")).toEqual({ kind: "taken", tag: uni });
  expect(newTag(all, " Deep   work ")).toEqual({ kind: "new", name: "Deep work", color: nextTagTone(2) });
});

test("renaming: the same or nothing changes nothing, another tag's name offers a merge, its own in capitals is a rename", () => {
  expect(tagRename(all, uni, "")).toEqual({ kind: "same" });
  expect(tagRename(all, uni, " Uni ")).toEqual({ kind: "same" });
  expect(tagRename(all, uni, "HOME")).toEqual({ kind: "taken", tag: home });
  expect(tagRename(all, uni, "UNI")).toEqual({ kind: "rename", name: "UNI" });
});

test("the questions and what's said after count the tasks", () => {
  expect(deleteTagWarning({ tasks: 0, entries: 0 })).toContain("No task has this tag.");
  expect(deleteTagWarning({ tasks: 1, entries: 0 })).toContain("the 1 task that has it");
  expect(deleteTagWarning({ tasks: 3, entries: 0 })).toContain("the 3 tasks that have it");
  expect(tagDeleted("Uni", { tasks: 0, entries: 0 })).toBe("Deleted “Uni”.");
  expect(tagDeleted("Uni", { tasks: 1, entries: 0 })).toBe("Deleted “Uni” and took it off 1 task.");
  expect(mergeTagWarning("Uni", { tasks: 0, entries: 0 }, "Home")).toBe("Nothing is tagged with it, so “Uni” is deleted. This can't be undone.");
  expect(mergeTagWarning("Uni", { tasks: 2, entries: 0 }, "Home")).toBe("The 2 tasks tagged “Uni” get “Home” instead, and “Uni” is deleted. This can't be undone.");
  expect(tagsMerged({ tasks: 0, entries: 0 }, "Home")).toBe("Merged into “Home”.");
  expect(tagsMerged({ tasks: 1, entries: 0 }, "Home")).toBe("Merged. 1 task now has “Home”.");
});

test("routine entries are counted beside the tasks", () => {
  expect(tagUsesLabel({ tasks: 0, entries: 0 })).toBe("No tasks");
  expect(tagUsesLabel({ tasks: 3, entries: 0 })).toBe("3 tasks");
  expect(tagUsesLabel({ tasks: 0, entries: 1 })).toBe("1 routine entry");
  expect(tagUsesLabel({ tasks: 1, entries: 2 })).toBe("1 task · 2 routine entries");
  expect(deleteTagWarning({ tasks: 0, entries: 1 })).toContain("the 1 routine entry that has it; the routines stay.");
  expect(deleteTagWarning({ tasks: 3, entries: 1 })).toContain("the 3 tasks and 1 routine entry that have it; the tasks and routines stay.");
  expect(tagDeleted("Uni", { tasks: 1, entries: 1 })).toBe("Deleted “Uni” and took it off 1 task and 1 routine entry.");
  expect(mergeTagWarning("Uni", { tasks: 0, entries: 1 }, "Home")).toContain("The routine entry tagged “Uni” gets “Home” instead");
  expect(mergeTagWarning("Uni", { tasks: 2, entries: 1 }, "Home")).toContain("The 2 tasks and 1 routine entry tagged “Uni” get “Home” instead");
  expect(tagsMerged({ tasks: 1, entries: 1 }, "Home")).toBe("Merged. 1 task and 1 routine entry now have “Home”.");
});
