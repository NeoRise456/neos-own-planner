import type { Tag } from "@planner/core";
import { expect, test } from "vitest";
import { deleteTagWarning, mergeTagWarning, newTag, nextTagTone, tagDeleted, tagRename, tagsMerged } from "../src/index";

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
  expect(deleteTagWarning(0)).toContain("No task has this tag.");
  expect(deleteTagWarning(1)).toContain("the 1 task that has it");
  expect(deleteTagWarning(3)).toContain("the 3 tasks that have it");
  expect(tagDeleted("Uni", 0)).toBe("Deleted “Uni”.");
  expect(tagDeleted("Uni", 1)).toBe("Deleted “Uni” and took it off 1 task.");
  expect(mergeTagWarning("Uni", 0, "Home")).toBe("Nothing is tagged with it, so “Uni” is deleted. This can't be undone.");
  expect(mergeTagWarning("Uni", 2, "Home")).toBe("The 2 tasks tagged “Uni” get “Home” instead, and “Uni” is deleted. This can't be undone.");
  expect(tagsMerged(0, "Home")).toBe("Merged into “Home”.");
  expect(tagsMerged(1, "Home")).toBe("Merged. 1 task now has “Home”.");
});
