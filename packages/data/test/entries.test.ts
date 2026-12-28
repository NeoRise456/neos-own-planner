/**
 * The phone runs another version of PowerSync, so what it imports must never load the one
 * pinned here for the desktop. Only `powersync-schema` may.
 */
import { expect, test, vi } from "vitest";

const loaded = vi.hoisted(() => vi.fn());

vi.mock("@powersync/common", async (original) => {
  loaded();
  return await original();
});

test("only the powersync-schema entry loads @powersync/common", async () => {
  await import("../src/index");
  await import("../src/react");
  await import("../src/rows");
  await import("../src/schema");
  expect(loaded).not.toHaveBeenCalled();

  const { schema } = await import("../src/powersync-schema");
  expect(loaded).toHaveBeenCalled();
  expect(schema.tables.length).toBeGreaterThan(0);
});
