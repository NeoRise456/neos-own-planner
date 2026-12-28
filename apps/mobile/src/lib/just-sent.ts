import { useRef } from "react";

/** Longer than this without a letter and the box was surely emptied. */
const EMPTIED_MS = 1000;

/**
 * For a box that's emptied and stays open for the next one. Whoever types on right after Enter can be
 * faster than the emptying, and then the box still carries what was just sent: `rest` takes it off.
 */
export function useJustSent() {
  const last = useRef({ text: "", at: 0 });
  return {
    /** Empty when the words went back to the box. */
    sent(text: string) {
      last.current = { text, at: Date.now() };
    },
    rest(typed: string) {
      const { text, at } = last.current;
      if (!text || Date.now() - at > EMPTIED_MS || !typed.startsWith(text)) {
        last.current.text = "";
        return typed;
      }
      last.current.at = Date.now();
      return typed.slice(text.length);
    },
  };
}
