import type { Protocol, Routine, RoutineEntry } from "@planner/core";
import { expect, test } from "vitest";
import { deleteProtocolWarning, findStep, groupProtocols, nobodyUsesIt, protocolCardUses, protocolsSummary, stepNumber, stepsLabel, whyKeepProtocol } from "../src/index";

const TODAY = "2026-11-10";
const protocol = (id: string, title = id): Protocol => ({ id, title, steps: [] });
const routine = (id: string, dates: Partial<Routine> = {}): Routine => ({
  id,
  title: id,
  startDate: "2026-11-01",
  endDate: "2026-11-30",
  lineage: id,
  publishedAt: "2026-11-01T08:00+00:00",
  ...dates,
});
const entry = (routineId: string, protocolId: string, id = `${routineId}-${protocolId}`): RoutineEntry => ({
  id,
  routineId,
  versions: [{ from: "2026-01-01", title: id, tags: [], protocolId, rule: { freq: "daily", interval: 1 }, perDay: { kind: "times", times: [{}] } }],
});

const routines = [routine("Gym"), routine("Old", { startDate: "2026-01-01", endDate: "2026-02-01" }), routine("Plan", { publishedAt: undefined })];
const entries = [entry("Gym", "warm-up"), entry("Old", "stretch"), entry("Plan", "shower")];
const groups = groupProtocols([protocol("stretch"), protocol("warm-up"), protocol("shower"), protocol("packing")], routines, entries, TODAY);
const byId = new Map(routines.map((r) => [r.id, r]));
const usesOf = (id: string) => protocolCardUses(groups.flatMap((g) => g.items).find((i) => i.protocol.id === id)!.usage, byId);

test("the page: active, unused, past, by title inside each, with only the groups that have any", () => {
  expect(groups.map((g) => [g.label, g.items.map((i) => i.protocol.id)])).toEqual([
    ["Active", ["warm-up"]],
    ["Unused", ["packing", "shower"]],
    ["Past", ["stretch"]],
  ]);
  expect(protocolsSummary(groups)).toBe("1 active · 2 unused · 1 past");
  expect(groupProtocols([protocol("x")], [], [], TODAY).map((g) => g.label)).toEqual(["Unused"]);
  expect(groupProtocols([], routines, entries, TODAY)).toEqual([]);
});

test("a card says who uses it", () => {
  expect(usesOf("warm-up")).toMatchObject({ line: "Gym", more: undefined });
  expect(usesOf("packing")).toMatchObject({ line: "No routine uses it yet", shown: [] });
  expect(usesOf("shower").line).toBe("In a draft: Plan");
  expect(usesOf("stretch").line).toBe("Used before by Old");
});

test("a card names two routines, once each when a restarted one keeps its name", () => {
  const many = ["a", "b", "c", "d"].map((id) => routine(id, { title: id === "b" ? "a" : id }));
  const [group] = groupProtocols([protocol("p")], many, many.map((r) => entry(r.id, "p")), TODAY);
  const uses = protocolCardUses(group!.items[0]!.usage, new Map(many.map((r) => [r.id, r])));
  expect(uses).toMatchObject({ line: "a, c", more: "+1 more" });
});

test("only an unused one can be deleted, and the question says what loses it", () => {
  const [active, unused, past] = groups.map((g) => whyKeepProtocol(g.items[0]!.usage));
  expect(active).toContain("Remove it from that entry first.");
  expect(unused).toBeNull();
  expect(past).toContain("part of their history");
  expect(deleteProtocolWarning(0, 0)).toBe("Nothing uses it, so nothing else changes.");
  expect(deleteProtocolWarning(1, 2)).toBe("No running or past routine uses it. 1 draft entry and 2 one-off tasks will just lose it.");
  expect(nobodyUsesIt(0)).toBe("No routine uses it yet");
  expect(nobodyUsesIt(1)).toBe("No routine uses it yet · 1 one-off task");
});

test("steps are numbered from 01 and counted", () => {
  expect([stepNumber(0), stepNumber(11)]).toEqual(["01", "12"]);
  expect([0, 1, 3].map(stepsLabel)).toEqual(["No steps yet", "1 step", "3 steps"]);
});

test("a step is found where it is now, also when another device moved it", () => {
  expect(findStep(["a", "b", "c"], 1, "b")).toBe(1);
  expect(findStep(["new", "a", "b", "c"], 1, "b")).toBe(2);
  expect(findStep(["rinse", "soap", "dry", "rinse"], 2, "rinse")).toBe(3);
  expect(findStep(["rinse", "soap", "rinse"], 0, "rinse")).toBe(0);
  expect(findStep(["a", "c"], 1, "b")).toBe(-1);
});
