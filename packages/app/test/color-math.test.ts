import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex, normalizeHex, TONES } from "../src";

describe("the color picker's math", () => {
  it("reads a hex with or without #, short or long", () => {
    expect(normalizeHex("b9a6f0")).toBe("#B9A6F0");
    expect(normalizeHex(" #abc ")).toBe("#AABBCC");
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("lilac")).toBeNull();
  });

  it("goes to hue, saturation, brightness and back", () => {
    expect(hexToHsv("#FF0000")).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    for (const hex of ["#FFFFFF", "#000000", "#00FF00", "#0000FF", "#FFFF00"]) expect(hsvToHex(hexToHsv(hex)!)).toBe(hex);
    // The hue is a whole number: a tone comes back within a hair.
    for (const tone of Object.values(TONES)) {
      const [a, b] = [tone, hsvToHex(hexToHsv(tone)!)].map((h) => parseInt(h.slice(1), 16));
      for (const shift of [16, 8, 0]) expect(Math.abs(((a! >> shift) & 255) - ((b! >> shift) & 255))).toBeLessThanOrEqual(1);
    }
  });
});
