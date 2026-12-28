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
  await act(Promise.reject(new Error("disk full")));
  expect(show.mock.calls).toEqual([["There's no task with id t1."], ["Something went wrong: disk full"]]);
});

test("actOk says whether it worked, also when nothing comes back", async () => {
  expect(await actOk(Promise.resolve(undefined), "Deleted")).toBe(true);
  expect(await actOk(Promise.reject(new Error("no")))).toBe(false);
});
