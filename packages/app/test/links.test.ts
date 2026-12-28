import { expect, test } from "vitest";
import { linkParts } from "../src/index";

const links = (text: string) => linkParts(text).flatMap((p) => (p.href ? [[p.text, p.href]] : []));

test("the text stays the same, cut where a link starts and ends", () => {
  const text = "Ask at https://example.com/library, or call 01 555 0100.\nThen write to a.b+c@example.co.uk";
  expect(linkParts(text).map((p) => p.text).join("")).toBe(text);
  expect(links(text)).toEqual([
    ["https://example.com/library", "https://example.com/library"],
    ["01 555 0100", "tel:015550100"],
    ["a.b+c@example.co.uk", "mailto:a.b+c@example.co.uk"],
  ]);
  expect(linkParts("Chapter 4")).toEqual([{ text: "Chapter 4" }]);
  expect(linkParts("")).toEqual([]);
});

test("a link keeps its own brackets and query, not the sentence's punctuation", () => {
  expect(links("(see www.example.com/a?b=1&c=2).")).toEqual([["www.example.com/a?b=1&c=2", "https://www.example.com/a?b=1&c=2"]]);
  expect(links("https://example.com/Cell_(biology)")).toEqual([["https://example.com/Cell_(biology)", "https://example.com/Cell_(biology)"]]);
  expect(links("https:// or www.")).toEqual([]);
});

test("phone numbers in the ways people write them", () => {
  for (const [text, href] of [
    ["+51 987 654 321", "tel:+51987654321"],
    ["(01) 555-0100", "tel:015550100"],
    ["987654321", "tel:987654321"],
    ["555-0100", "tel:5550100"],
  ]) {
    expect(links(`Call ${text}, ask for Ana`)).toEqual([[text, href]]);
  }
});

test("dates, times, prices, short numbers and codes aren't phone numbers", () => {
  for (const text of ["2026-12-27", "27-12-2026", "27/12/2026", "18:30-19:00", "page 120 to 135", "1234567.89", "$1500000", "AB1234567", "#12345678", "12345678901234567890"]) {
    expect(links(`x ${text} y`)).toEqual([]);
  }
});

test("only http(s), mailto and tel", () => {
  expect(links("javascript:alert(1) intent://scan file:///data/x tel:123 ftp://example.com")).toEqual([]);
});
