import { useEffect, useState } from "react";
import { useAccount } from "@planner/app";

/** Longer than the moment between something being saved, or deleted here, and it being read again. */
const GONE_AFTER = 500;
/** What's still coming down from the server gets this long. */
const COMING_AFTER = 10_000;

/**
 * For a screen about one thing (a task, a routine) that may be deleted while it's open, here or on
 * another device. `here`: it was read; `loading`: nobody knows yet. `gone` waits a moment before
 * saying so. `behind`: not in step with the server, so it may just not be on this phone yet.
 */
export function useGone(here: boolean, loading: boolean): { gone: boolean; behind: boolean } {
  const [gone, setGone] = useState(false);
  if (here && gone) setGone(false);
  const account = useAccount();
  const behind = account.status === "signed-in" && !account.sync.caughtUp;
  const coming = behind && account.sync.connection !== "offline";

  const missing = !here && !loading;
  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => setGone(true), coming ? COMING_AFTER : GONE_AFTER);
    return () => clearTimeout(timer);
  }, [missing, coming]);
  return { gone, behind };
}
