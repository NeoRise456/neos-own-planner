/**
 * Where the shell's scroll area is, page by page. All pages share one scroll area, so a page
 * opened from halfway down a long list would open halfway down too. With this hook a page
 * starts at the top, and a list that `remember`s comes back to where it was left.
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

const left = new Map<string, number>();

/** `ref` goes on the page's <main>; `ready` = its content is on screen (so there's height to scroll). */
export function usePageScroll(path: string, ready: boolean, { remember = false } = {}): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const area = ref.current?.parentElement;
    if (!ready || !area) return;
    area.scrollTop = left.get(path) ?? 0;
    const keep = () => left.set(path, area.scrollTop);
    if (remember) area.addEventListener("scroll", keep, { passive: true });
    return () => {
      area.removeEventListener("scroll", keep);
      area.scrollTop = 0;
    };
  }, [path, ready, remember]);
  return ref;
}

/** The sidebar opens a list from the top; only going back returns to where you were. */
export const forgetScroll = (path: string) => void left.delete(path);
