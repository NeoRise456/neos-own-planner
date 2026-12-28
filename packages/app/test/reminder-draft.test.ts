import { expect, test } from "vitest";
import { SETTINGS_LEADS, leadOptions, pickLead, readReminder, reminderDraft, typeLead } from "../src/index";

test("a setting and its control are the same thing both ways", () => {
  for (const setting of [undefined, "off", 0, 15, 1440, 7, 120, 2880] as const) {
    expect(readReminder(reminderDraft(setting))).toEqual({ setting });
  }
  expect(reminderDraft(120)).toEqual({ choice: "custom", amount: "2", unit: 60 });
  // 10 is offered in Settings, and custom in a task.
  expect(reminderDraft(10, SETTINGS_LEADS).choice).toBe("10");
  expect(reminderDraft(10).choice).toBe("custom");
});

test("Custom… starts from what was picked, or from the default", () => {
  expect(pickLead(reminderDraft(60), "custom")).toEqual({ choice: "custom", amount: "1", unit: 60 });
  expect(pickLead(reminderDraft(undefined), "custom", 45)).toEqual({ choice: "custom", amount: "45", unit: 1 });
  expect(pickLead(reminderDraft("off"), "custom")).toEqual({ choice: "custom", amount: "10", unit: 1 });
  // Already custom: picking it again keeps what was typed.
  const typed = { choice: "custom", amount: "", unit: 60 };
  expect(pickLead(typed, "custom", 45)).toEqual(typed);
});

test("a custom lead needs a number", () => {
  const draft = typeLead(reminderDraft(7), "1a2");
  expect(draft.amount).toBe("12");
  expect(readReminder(draft)).toEqual({ setting: 12 });
  expect(readReminder(typeLead(draft, ""))).toEqual({ error: "How long before? Type a number." });
});

test("the list: Default and Off only for a task's own reminder", () => {
  expect(leadOptions([0, 30], "deadline", 30).map((o) => o.label)).toEqual(["Default (30m before)", "Off", "At the deadline", "30m before", "Custom…"]);
  expect(leadOptions([0], "start").map((o) => o.value)).toEqual(["0", "custom"]);
});
