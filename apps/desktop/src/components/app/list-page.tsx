/**
 * The pieces of the Routines and Protocols lists (DESIGN.md "Routine and protocol lists"):
 * the page's heading with its "New …" button, a group of cards under a label, the card
 * itself, and the way back from a detail page.
 */
import { type ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "@/lib/cn";
import { usePlanLock } from "@/lib/plan-lock";
import { Button } from "@/components/ui/button";
import { Label, SectionHeader } from "@/components/ui/bits";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@/components/ui/icons";
import { PlanLockNote } from "./plan-lock";

/** `summary`: how many of each ("1 active · 2 drafts · 8 ended"). */
export function ListHeading({ title, summary, action, onAction }: { title: string; summary: string; action: string; onAction: () => void }) {
  const locked = usePlanLock() !== null;
  return (
    <>
      <div className="flex items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <Label>{summary}</Label>
          <h1 className="read m-0 text-[34px] leading-[38px] font-extrabold tracking-[-.02em] text-fg-white">{title}</h1>
        </div>
        <Button variant="primary" size="lg" className="shrink-0" disabled={locked} onClick={onAction}>
          <PlusIcon />
          {action}
        </Button>
      </div>
      <PlanLockNote className="mt-6" />
    </>
  );
}

/** `order`: how its cards are sorted, in words. `empty`: the line shown instead of the cards. */
export function CardGroup({ label, order, empty, children }: { label: string; order: string; empty?: string | false; children?: ReactNode }) {
  return (
    <section className="mt-[34px]">
      <SectionHeader label={label} note={empty ? undefined : order} />
      {empty ? <p className="mt-3 mb-0 font-ui text-[12px] leading-[18px] text-fg-label">{empty}</p> : children}
    </section>
  );
}

/** As many equal columns as fit: two in the smallest window, three from about 1200px. */
export function CardGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("mt-3.5 grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3", className)}>{children}</div>;
}

/** A year of ended routines, folded or open. */
export function YearFold({ year, count, open, onToggle, children }: { year: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="-ml-2.5 inline-flex h-8 items-center gap-2 rounded-btn px-2.5 transition-colors duration-[120ms] hover:bg-ink-line-faint"
      >
        <span className="font-ui text-[13px] text-fg tabular-nums">{year}</span>
        <span className="font-ui text-[11px] text-fg-label tabular-nums">{count}</span>
        <ChevronRightIcon size={9} className="text-fg-label transition-transform duration-200" style={{ transform: `rotate(${open ? 90 : 0}deg)` }} />
      </button>
      {open && <CardGrid className="mt-1.5 mb-3">{children}</CardGrid>}
    </div>
  );
}

/** The whole card is the link. `quiet`: over or past, it sits back. */
export function ListCard({ quiet, className, ...link }: LinkProps & { quiet?: boolean; className?: string; children: ReactNode }) {
  return (
    <Link
      {...link}
      className={cn(
        "box-border flex min-w-0 flex-col rounded-tile border text-left no-underline transition-colors duration-[120ms] hover:border-ink-line-dash hover:bg-ink-hover",
        quiet ? "gap-2 border-ink-line-soft px-4 py-3.5" : "gap-4 border-ink-line px-[18px] py-4",
        className,
      )}
    />
  );
}

/** Above a detail page's title: the only way back, now that the sidebar has no list. */
export function BackToList({ to, children }: { to: "/routines" | "/protocols"; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="mb-4 -ml-2.5 inline-flex h-8 items-center gap-2 self-start rounded-btn px-2.5 font-ui text-[12px] text-fg-label no-underline transition-colors duration-[120ms] hover:bg-ink-line-faint hover:text-fg"
    >
      <ChevronLeftIcon size={9} />
      {children}
    </Link>
  );
}
