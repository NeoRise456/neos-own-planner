import type { ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { cn } from "@/lib/cn";
import { useNow } from "@/lib/use-now";
import { protocolStatus, routineStatus, todayOf } from "@planner/core";
import { useClock } from "@/lib/clock";
import { useProtocolMap, useRoutineModel, useTodoDay } from "@/lib/data-hooks";
import { formatOffset } from "@/stores/ui";
import { forgetScroll } from "@/lib/page-scroll";
import { useSettings } from "@/lib/settings";
import { DotLogo } from "@/components/ui/bits";
import {
  CalendarIcon,
  ProtocolsIcon,
  RoutinesIcon,
  SettingsIcon,
  TodoIcon,
} from "@/components/ui/icons";
import { AccountRow } from "./account";

/**
 * Sidebar — screens/03-sidebar. 220 wide, black, right edge #1A1A1A.
 * Nav items 36 tall; the active one is a white pill with black text.
 * Routines and Protocols open their page of cards; there are no lists in here (they grow all year).
 */
export function Sidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const clock = useClock();
  const { todo } = useTodoDay(todayOf(clock), clock);
  const today = todayOf(clock);
  const { routines, entries } = useRoutineModel();
  const protocols = [...useProtocolMap().values()];

  const openCount = todo.missed.length + todo.scheduled.length + todo.during.length + todo.anytime.length;
  // What's live now, next to each name: the lists themselves are their pages.
  const activeRoutines = routines.filter((r) => ["active", "upcoming"].includes(routineStatus(r, today))).length;
  const activeProtocols = protocols.filter((p) => protocolStatus(p.id, routines, entries, today) === "active").length;

  const on = (p: string) => path === p || path.startsWith(`${p}/`);

  return (
    <nav
      aria-label="Main"
      className="relative flex h-full w-[220px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-ink-line-soft bg-black px-3 pt-[18px] pb-4 font-ui text-[13px] text-fg"
    >
      {/* Also drags the window (the title bar now starts right of the sidebar).
          Children ignore the mouse so the drag starts from anywhere in the row. */}
      <div data-tauri-drag-region className="flex items-center gap-2.5 px-2 pt-0.5 pb-[22px] select-none">
        <DotLogo className="pointer-events-none" />
        <span className="pointer-events-none text-[14px] font-semibold text-fg-white">planner</span>
      </div>

      <NavItem to="/todo" icon={<TodoIcon />} label="Todo" badge={String(openCount)} active={on("/todo")} />
      <NavItem to="/calendar" icon={<CalendarIcon />} label="Calendar" active={on("/calendar")} />
      <NavItem to="/routines" icon={<RoutinesIcon />} label="Routines" badge={String(activeRoutines)} active={on("/routines")} />
      <NavItem to="/protocols" icon={<ProtocolsIcon />} label="Protocols" badge={String(activeProtocols)} active={on("/protocols")} />

      <div className="mt-auto flex flex-col gap-1 pt-6">
        <SidebarClock />
        <div className="mt-3 border-t border-ink-line-soft" />
        <AccountRow />
        <Link
          to="/settings"
          className={cn(
            "flex h-9 items-center gap-2.5 rounded-card px-2.5 text-[13px] no-underline transition-colors",
            on("/settings") ? "bg-fg-white font-semibold text-black" : "text-fg-label hover:bg-ink-line-faint hover:text-fg",
          )}
        >
          <SettingsIcon />
          Settings
        </Link>
      </div>
    </nav>
  );
}

function NavItem({
  to,
  icon,
  label,
  badge,
  active,
}: {
  to: "/todo" | "/calendar" | "/routines" | "/protocols";
  icon: ReactNode;
  label: string;
  badge?: string;
  active: boolean;
}) {
  return (
    <Link
      to={to}
      onClick={() => forgetScroll(to)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2.5 rounded-card px-2.5 text-[13px] no-underline transition-colors duration-[120ms]",
        active ? "bg-fg-white font-semibold text-black" : "text-fg-label hover:bg-ink-line-faint hover:text-fg",
      )}
    >
      {icon}
      <span className="flex-1">{label}</span>
      {badge && badge !== "0" && (
        <span className={cn("text-[11px] tabular-nums", active ? "text-[#555555]" : "text-fg-label")}>{badge}</span>
      )}
    </Link>
  );
}

/**
 * The app's one clock: time big in the dot-matrix glyph font (same family as the
 * logo and task glyphs), then date and zone, stacked big → small so they read as
 * one unit. Click → Settings to change the time zone.
 */
function SidebarClock() {
  const now = useNow();
  const { offset } = useSettings();
  return (
    <div role="timer" aria-label={`${now.label}, ${now.dateLabel}, ${formatOffset(offset)}`} className="flex flex-col gap-1.5 px-2.5 py-2">
      <span className="glyph text-[34px] leading-none tracking-[.04em] text-fg-white tabular-nums">{now.label}</span>
      <span className="font-ui text-[12px] leading-4 text-fg-secondary uppercase">{now.dateLabel}</span>
      <span className="font-ui text-[11px] leading-[14px] text-fg-label tabular-nums">{formatOffset(offset)}</span>
    </div>
  );
}
