import { expect, it, vi } from "vitest";
import { draftKeeper } from "../src/draft-keeper";

/** Each write waits until it's let through, like a slow disk. */
function slowDrafts() {
  const done: string[] = [];
  const waiting: (() => void)[] = [];
  const write = (what: string) => new Promise<void>((ok) => waiting.push(() => (done.push(what), ok())));
  return {
    done,
    drafts: { save: (_: string, value: unknown) => write(`save ${value}`), clear: () => write("clear") },
    async letThrough() {
      while (waiting.length) {
        waiting.shift()!();
        await new Promise((r) => setTimeout(r));
      }
    },
  };
}

it("while one is being written only the latest waits", async () => {
  const { drafts, done, letThrough } = slowDrafts();
  const keeper = draftKeeper<string>(drafts, "task-form");
  for (const words of ["D", "De", "Den", "Dent"]) void keeper.keep(words);
  await letThrough();
  expect(done).toEqual(["save D", "save Dent"]);
  void keeper.keep("Dentist");
  await letThrough();
  expect(done.at(-1)).toBe("save Dentist");
});

it("dropping it wins over what was still being written", async () => {
  const { drafts, done, letThrough } = slowDrafts();
  const keeper = draftKeeper<string>(drafts, "task-form");
  void keeper.keep("D");
  void keeper.keep("De");
  const dropped = keeper.drop();
  await letThrough();
  await dropped;
  expect(done).toEqual(["save D", "clear"]);
});

it("a write that fails doesn't stop the next one", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const save = vi.fn().mockRejectedValueOnce(new Error("disk full")).mockResolvedValue(undefined);
  const keeper = draftKeeper<string>({ save, clear: vi.fn() }, "task-form");
  await keeper.keep("D");
  await keeper.keep("De");
  expect(save).toHaveBeenLastCalledWith("task-form", "De");
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
