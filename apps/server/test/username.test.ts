import { describe, expect, it } from "vitest";
import { isValidUsername, normalizeUsername } from "../src/username";

describe("normalizeUsername", () => {
  it("drops spaces around and lowercases", () => {
    expect(normalizeUsername("  Neo ")).toBe("neo");
    expect(normalizeUsername("Ana.Maria")).toBe("ana.maria");
  });
});

describe("isValidUsername", () => {
  it.each(["neo", "ana.maria", "juan-pablo", "a1b", "neo2026", "x.y-z"])("accepts %s", (name) => {
    expect(isValidUsername(name)).toBe(true);
  });

  it.each([
    ["uppercase (before normalizing)", "Neo"],
    ["a space inside", "neo planner"],
    ["an accent", "josé"],
    ["an underscore", "neo_planner"],
    ["starting with a dot", ".neo"],
    ["ending with a dash", "neo-"],
    ["two separators in a row", "ana..maria"],
    ["a dot then a dash", "ana.-maria"],
    ["an @", "neo@home"],
  ])("refuses %s", (_why, name) => {
    expect(isValidUsername(name)).toBe(false);
  });
});
