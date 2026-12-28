/** The math of the color pickers: hue, saturation and value (brightness), and back to "#RRGGBB". Display only. */

export interface Hsv {
  /** 0–359 */
  h: number;
  /** 0–1 */
  s: number;
  v: number;
}

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** "b9a6f0", "#B9A6F0", "#abc" → "#B9A6F0"; anything else → null. */
export function normalizeHex(text: string): string | null {
  let t = text.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(t)) t = t.replace(/./g, (c) => c + c);
  return /^[0-9a-f]{6}$/i.test(t) ? `#${t.toUpperCase()}` : null;
}

export function hexToHsv(hex: string): Hsv | null {
  const n = normalizeHex(hex);
  if (!n) return null;
  const int = parseInt(n.slice(1), 16);
  const [r, g, b] = [(int >> 16) / 255, ((int >> 8) & 255) / 255, (int & 255) / 255];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round((h * 60 + 360) % 360), s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}
