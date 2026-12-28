import { useEffect, useRef } from "react";
import { usePanGesture } from "react-native-gesture-handler";
import { SlideInLeft, SlideInRight } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/** Sideways to the next (1) or the previous (-1). Up and down stays the list's. The same measures as Todo's. */
export function useSwipe(turn: (by: 1 | -1) => void) {
  return usePanGesture({
    // Three fingers are ColorOS's screenshot.
    maxPointers: 1,
    activeOffsetX: [-24, 24],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      if (!e.canceled && Math.abs(e.translationX) > 60) scheduleOnRN(turn, e.translationX < 0 ? 1 : -1);
    },
  });
}

/** How what's new comes in: from the side it was on. `at` sorts as text (a day, a month). */
export function useSlideIn(at: string) {
  const drawn = useRef(at);
  const entering = at === drawn.current ? undefined : at > drawn.current ? SlideInRight.duration(180) : SlideInLeft.duration(180);
  useEffect(() => {
    drawn.current = at;
  }, [at]);
  return entering;
}
