/**
 * The links, emails and phone numbers inside a text someone wrote (a task's notes), so an app can
 * make them tappable. The addresses it gives are always http(s), mailto or tel, nothing else.
 */

export interface TextPart {
  text: string;
  /** Where tapping it goes. Not set: plain text. */
  href?: string;
}

const URL = String.raw`(?:https?:\/\/|www\.)[^\s<>"“”«»]+`;
const EMAIL = String.raw`[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+`;
/** Digits with spaces, dashes or brackets between them; `isPhone` decides. */
const DIGITS = String.raw`(?:\+|\()?\d(?:[ ()-]{0,2}\d){6,14}`;
/** Numbered groups: the phone's JavaScript engine gives no `groups` here. */
const FIND = new RegExp(`(${URL})|(${EMAIL})|(${DIGITS})`, "gi");

/** Not a date (2026-12-27, 27-12-2026), nor part of a longer code, price or time. */
function isPhone(found: string, before: string, after: string): boolean {
  if (/^\d{4}-\d{1,2}-\d{1,2}|^\d{1,2}-\d{1,2}-\d{4}/.test(found)) return false;
  return !/[\w.,:/#$€£-]$/.test(before) && !/^(?:[\w:/%€-]|[.,]\d)/.test(after);
}

/** Without the full stop, comma or bracket that closes the sentence around it. */
function trimmed(found: string): string {
  let out = found;
  for (;;) {
    const last = out.at(-1) ?? "";
    const loose = (last === ")" && !out.includes("(")) || (last === "]" && !out.includes("["));
    if (!loose && !/[.,;:!?'’*_]/.test(last)) return out;
    out = out.slice(0, -1);
  }
}

/** The text in order, cut into plain parts and tappable ones. Joined, it's the same text. */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(FIND)) {
    const [, url, , phone] = m;
    const found = phone ? m[0] : trimmed(m[0]);
    if (phone && !isPhone(found, text.slice(0, m.index), text.slice(m.index + found.length))) continue;
    if (url && /^(?:https?:\/\/|www\.)$/i.test(found)) continue;
    const href = url ? (/^http/i.test(found) ? found : `https://${found}`) : phone ? `tel:${found.replace(/[^\d+]/g, "")}` : `mailto:${found}`;
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: found, href });
    at = m.index + found.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}
