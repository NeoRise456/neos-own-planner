import { useRef } from "react";

/** Longer than this without a letter and the box was surely emptied. */
const EMPTIED_MS = 3000;

/**
 * For a box that's emptied and stays open for the next one. Whoever types on right after Enter can be
 * faster than the emptying, and then the box still carries what was already sent: `rest` takes it off.
 */
export function useJustSent() {
  /** `box` is all the box said last; `carried`, the start of it that was sent. */
  const last = useRef({ box: "", carried: "", at: 0 });
  return {
    /** What was sent; empty when it went back to the box. */
    sent(text: string) {
      const { box } = last.current;
      last.current = { box, carried: text && box.endsWith(text) ? box : text, at: Date.now() };
    },
    rest(box: string) {
      const { carried, at } = last.current;
      const now = Date.now();
      const still = carried !== "" && now - at <= EMPTIED_MS && box.startsWith(carried);
      last.current = { box, carried: still ? carried : "", at: now };
      return still ? box.slice(carried.length) : box;
    },
  };
}
