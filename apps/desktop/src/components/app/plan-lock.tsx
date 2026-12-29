import { cn } from "@/lib/cn";
import { usePlanLock } from "@planner/app";

/**
 * The one line that says why routines and protocols can't be edited (signed in, not
 * connected). Nothing while they can. The buttons beside it are disabled, never hidden.
 */
export function PlanLockNote({ className }: { className?: string }) {
  return <LockNote lock={usePlanLock()} className={className} />;
}

/** The same line for another lock (Settings → Tags). */
export function LockNote({ lock, className }: { lock: string | null; className?: string }) {
  if (!lock) return null;
  return (
    <p role="status" className={cn("m-0 rounded-card bg-ink-well px-3 py-2.5 font-ui text-[12px] leading-[18px] text-fg-secondary", className)}>
      {lock}
    </p>
  );
}
