import type { Tag } from "@planner/core";
import { expect, test } from "vitest";
import { type TagOption, addTagOption, addTypedTag, nextTagTone, stillThere, tagOptions, toTagRefs } from "../src/index";

const uni: Tag = { id: "t1", name: "Uni", color: "sky" };
const community: Tag = { id: "t2", name: "Community", color: "sage" };
const home: Tag = { id: "t3", name: "Home", color: "sand" };
const known = [community, home, uni];
const names = (options: TagOption[]) => options.map((o) => (o.kind === "tag" ? o.tag.name : `+${o.name}`));

test("the list: matches best first, then Create when no tag has that exact name", () => {
  expect(names(tagOptions(known, [], "un"))).toEqual(["Uni", "Community", "+un"]);
  expect(names(tagOptions(known, [], " UNI "))).toEqual(["Uni", "Community"]);
  expect(names(tagOptions(known, [], ""))).toEqual(["Community", "Home", "Uni"]);
});

test("what's already chosen isn't offered, new names included", () => {
  expect(names(tagOptions(known, [uni], ""))).toEqual(["Community", "Home"]);
  expect(names(tagOptions(known, [{ name: "Gym", color: "rose" }], "gym"))).toEqual([]);
});

test("picking adds the tag, or a new name with the next color in turn", () => {
  const one = addTagOption(known, [], { kind: "tag", tag: uni });
  const two = addTagOption(known, one, { kind: "create", name: "Gym" });
  const three = addTagOption(known, two, { kind: "create", name: "Run" });
  expect(three).toEqual([uni, { name: "Gym", color: nextTagTone(3) }, { name: "Run", color: nextTagTone(4) }]);
  expect(toTagRefs(two)).toEqual([{ id: "t1" }, { name: "Gym", color: nextTagTone(3) }]);
});

test("a typed name is taken whole: the tag with that name, a new one, or nothing", () => {
  expect(addTypedTag(known, [], " uni ")).toEqual([uni]);
  expect(addTypedTag(known, [], "un")).toEqual([{ name: "un", color: nextTagTone(3) }]);
  expect(addTypedTag(known, [uni], "UNI")).toEqual([uni]);
  expect(addTypedTag(known, [uni], "  ")).toEqual([uni]);
});

test("a chosen tag deleted meanwhile goes; a new name stays", () => {
  const gym = { name: "Gym", color: "rose" };
  expect(stillThere([home], [uni, gym, home])).toEqual([gym, home]);
});
