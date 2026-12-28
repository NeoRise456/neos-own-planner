import { expect, test } from "vitest";
import { createRepositories } from "../src/index";
import { testDb } from "./sqlite";

test("a draft is kept until it's cleared, one per place", async () => {
  const { drafts } = createRepositories(testDb(), { clock: () => ({ at: "2026-12-27T10:00", offset: 0 }) });
  expect(await drafts.get("task-form")).toBeNull();
  await drafts.save("task-form", { title: "Den" });
  await drafts.save("task-form", { title: "Dentist", tags: [] });
  await drafts.save("quick-add", "Milk");
  expect(await drafts.get("task-form")).toEqual({ title: "Dentist", tags: [] });
  await drafts.clear("task-form");
  expect(await drafts.get("task-form")).toBeNull();
  expect(await drafts.get("quick-add")).toBe("Milk");
});
