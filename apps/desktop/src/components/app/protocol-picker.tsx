import { useId, useState } from "react";
import type { Protocol, ProtocolStatus } from "@planner/core";
import { cn } from "@/lib/cn";
import { protocolNote, useProtocolChoices } from "@planner/app";
import { Input } from "@/components/ui/field";

/**
 * Pick one protocol (or none) — SYSTEMS.md "Finding and reusing". Searches titles and
 * steps, past protocols included, listed active → unused → past. Picking a past one for a
 * running routine makes it active again.
 */
export function ProtocolPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const listId = useId();
  const { rows, selected } = useProtocolChoices(value, query);

  return (
    <div className="flex flex-col gap-2">
      <Input
        type="search"
        aria-label="Search protocols"
        aria-controls={listId}
        placeholder="Search protocols, past ones too"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div
        id={listId}
        role="listbox"
        aria-label="Protocols"
        className="flex max-h-[188px] flex-col gap-px overflow-y-auto rounded-card border border-ink-line-soft p-1"
      >
        {!query.trim() && <Row label="None" selected={value === ""} onPick={() => onChange("")} />}
        {rows.map(({ protocol, status }) => (
          <Row key={protocol.id} protocol={protocol} status={status} selected={value === protocol.id} onPick={() => onChange(protocol.id)} />
        ))}
        {rows.length === 0 && (
          <span className="px-2.5 py-2 font-ui text-[12px] text-fg-label">No protocol matches “{query.trim()}”.</span>
        )}
      </div>
      {selected?.status === "past" && (
        <span className="font-ui text-[12px] text-fg-label">
          “{selected.protocol.title}” is a past protocol. Using it in a running routine makes it active again.
        </span>
      )}
    </div>
  );
}

function Row({
  protocol,
  status,
  label,
  selected,
  onPick,
}: {
  protocol?: Protocol;
  status?: ProtocolStatus;
  label?: string;
  selected: boolean;
  onPick: () => void;
}) {
  const past = status === "past";
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onPick}
      className={cn(
        "flex min-h-9 items-center gap-2.5 rounded-btn px-2.5 text-left font-ui text-[13px] transition-colors duration-[120ms]",
        selected ? "bg-fg-white font-semibold text-black" : "text-fg hover:bg-ink-fill",
      )}
    >
      {protocol ? (
        <>
          <span aria-hidden className={cn("size-2 shrink-0 rounded-[2px]", past && !selected ? "bg-ink-line-dash" : "bg-fg-label")} />
          <span className={cn("min-w-0 flex-1 truncate", past && !selected && "text-fg-secondary")}>{protocol.title}</span>
          <span className={cn("shrink-0 text-[11px] tabular-nums", selected ? "text-[#555555]" : "text-fg-label")}>
            {protocolNote({ protocol, status: status! })}
          </span>
        </>
      ) : (
        <span className={cn("flex-1", !selected && "text-fg-secondary")}>{label}</span>
      )}
    </button>
  );
}
