import { expect, it } from "vitest";
import { inPlaces, placesOf } from "../src/index";

const row = (id: string, done = false) => ({ id, done });
const idOf = (r: { id: string }) => r.id;
const before = { anytime: [row("a"), row("b"), row("c")], done: [row("d", true)] };
const places = placesOf(before, idOf);

it("keeps a ticked row where it was, already ticked", () => {
  const after = { anytime: [row("b"), row("c")], done: [row("a", true), row("d", true)] };
  expect(inPlaces(after, places, idOf)).toEqual({ anytime: [row("a", true), row("b"), row("c")], done: [row("d", true)] });
});

it("gives up when a row came or went", () => {
  expect(inPlaces({ anytime: [row("b"), row("c")], done: [row("d", true)] }, places, idOf)).toBeNull();
  expect(inPlaces({ anytime: [row("a"), row("b"), row("x")], done: [row("d", true)] }, places, idOf)).toBeNull();
  expect(inPlaces({ anytime: [...before.anytime, row("x")], done: before.done }, places, idOf)).toBeNull();
});
