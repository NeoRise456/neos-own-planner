import { DataError } from "@planner/data";
import { beforeEach, expect, test, vi } from "vitest";
import { createActions } from "../src/index";

const show = vi.fn();
const { act, actOk } = createActions(show);

beforeEach(() => {
  show.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("a result comes back, with its message", async () => {
  expect(await act(Promise.resolve(7), "Saved")).toBe(7);
  expect(show.mock.calls).toEqual([["Saved"]]);
  const done = vi.fn();
  await act(Promise.resolve(7), done);
  expect(done).toHaveBeenCalledWith(7);
});

test("a refusal is told in its own words, any other failure as one", async () => {
  expect(await act(Promise.reject(DataError.notFound("task", "t1")))).toBeUndefined();
  await act(Promise.reject(new Error("no idea")));
  expect(show.mock.calls).toEqual([["There's no task with id t1."], ["Something went wrong: no idea"]]);
});

test("no storage left is told as such, and not as SQLite says it", async () => {
  await act(Promise.reject(new Error("[op-sqlite] statement execution error: database or disk is full")));
  expect(show.mock.calls).toEqual([["Not saved: there's no storage left. Free up some space and try again."]]);
});

test("actOk says whether it worked, also when nothing comes back", async () => {
  expect(await actOk(Promise.resolve(undefined), "Deleted")).toBe(true);
  expect(await actOk(Promise.reject(new Error("no")))).toBe(false);
});
