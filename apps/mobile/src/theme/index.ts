/**
 * The design tokens (DESIGN.md), as plain React Native values: the same ones as the
 * desktop's `styles/tokens.css`. Change both together; never invent colors, radii or fonts.
 */
import type { TextStyle } from "react-native";

export const color = {
  // Surfaces and lines
  bg: "#000000",
  panel: "#050505",
  raised: "#0A0A0A",
  well: "#111111",
  lineFaint: "#141414",
  fill: "#1A1A1A",
  lineSoft: "#1A1A1A",
  /** Hover on the desktop; pressed here. */
  fillPressed: "#262626",
  line: "#2A2A2A",
  lineDash: "#3A3A3A",
  // Text
  white: "#FFFFFF",
  fg: "#F5F5F5",
  secondary: "#BDBDBD",
  ghost: "#A3A3A3",
  label: "#9A9A9A",
  /** Border of the field being written. */
  muted: "#8C8C8C",
  disabled: "#7A7A7A",
  placeholder: "#6B6B6B",
  onTone: "#0D0D0D",
  primaryPressed: "#DCDCDC",
  // Signal
  danger: "#FF4D4D",
  dangerFill: "#3A1111",
  dangerFillPressed: "#4A1515",
  error: "#FF3B3B",
  /** Border of a field with an error. */
  errorLine: "#5A1C1C",
} as const;

export const radius = { step: 3, chip: 4, btn: 6, card: 8, drop: 10, tile: 12 } as const;

/** The smallest touch target, in dp. */
export const TOUCH = 48;

/** One family per weight: Android finds an embedded font by its file's name. */
export const font = {
  /** Labels, buttons, meta, numbers. One weight. */
  ui: "DepartureMono-Regular",
  /** What the user typed, and headings. */
  read: "Figtree_500Medium",
  readRegular: "Figtree_400Regular",
  readStrong: "Figtree_600SemiBold",
  readHeavy: "Figtree_800ExtraBold",
  /** Dot-matrix, square dots. */
  glyph: "Doto_900Black",
} as const;

const base = { color: color.fg, includeFontPadding: false } satisfies TextStyle;

export const text = {
  title: { ...base, fontFamily: font.readHeavy, fontSize: 28, lineHeight: 32, color: color.white },
  body: { ...base, fontFamily: font.readStrong, fontSize: 16, lineHeight: 22 },
  ui: { ...base, fontFamily: font.ui, fontSize: 14, lineHeight: 18 },
  meta: { ...base, fontFamily: font.ui, fontSize: 12, lineHeight: 16, color: color.secondary },
  label: {
    ...base,
    fontFamily: font.ui,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.88,
    textTransform: "uppercase",
    color: color.label,
  },
  glyph: { ...base, fontFamily: font.glyph, fontSize: 18 },
} as const satisfies Record<string, TextStyle>;
