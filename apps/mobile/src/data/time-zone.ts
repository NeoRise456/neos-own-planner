/**
 * The phone's time zone, asked again as the app runs (landing in another country, a clock change).
 * `Date` alone would keep the one the app started with: see `offsetByIntl`. Asking takes
 * milliseconds and every screen wants it, so each answer is good for a few seconds.
 */
import { offsetByIntl, readOffsetWith } from "@planner/app";

const GOOD_FOR_MS = 3_000;

let answer = { offset: 0, until: 0 };

readOffsetWith(() => {
  const now = Date.now();
  // `until` far ahead: the phone's clock was set back.
  if (now >= answer.until || answer.until - now > GOOD_FOR_MS) {
    answer = { offset: offsetByIntl() ?? -new Date().getTimezoneOffset(), until: now + GOOD_FOR_MS };
  }
  return answer.offset;
});
