/**
 * Tag filter chips (Todo and Calendar): one chip per tag on the tasks in view; picking
 * one shows only that tag's tasks, picking it again shows everything. Past eight, the
 * rest wait behind "+N more"; the chosen one always shows.
 */
import type { Tag, Task } from "@planner/core";
import { cn } from "@/lib/cn";
import { type Tone, toneHex } from "@planner/app";
import { MoreButton, useFold } from "@/components/ui/bits";

/** How many tags it shows before "+N more". */
const TAGS_SHOWN = 8;

/** The tags on `tasks` (plus the chosen one, so it can be turned off), A→Z. */
export function tagsOf(tasks: Task[], tags: Map<string, Tag>, selected: string | null): Tag[] {
  const ids = new Set<string>();
  for (const t of tasks) for (const id of t.tags) ids.add(id);
  if (selected) ids.add(selected);
  return [...ids]
    .map((id) => tags.get(id))
    .filter((t): t is Tag => !!t)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function TagFilter({
  tags,
  selected,
  onSelect,
  className,
}: {
  tags: Tag[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  className?: string;
}) {
  const { shown, folds, open, setOpen } = useFold(tags, TAGS_SHOWN);
  const chosen = tags.find((t) => t.id === selected);
  const visible = chosen && !shown.includes(chosen) ? [...shown, chosen] : shown;
  return (
    <div role="group" aria-label="Filter by tag" className={cn("mt-4 flex flex-wrap gap-1.5", className)}>
      {visible.map((t) => {
        const on = t.id === selected;
        return (
          <button
            key={t.id}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(on ? null : t.id)}
            className={cn(
              "inline-flex h-7 items-center gap-2 rounded-chip px-2.5 font-ui text-[12px] transition-colors duration-[120ms] ease-snap",
              on ? "bg-fg-white text-black hover:bg-primary-hover" : "bg-ink-fill text-fg-secondary hover:bg-ink-fill-hover hover:text-fg-white",
            )}
          >
            <span aria-hidden className="size-2 rounded-[2px]" style={{ background: toneHex(t.color as Tone) }} />
            {t.name}
          </button>
        );
      })}
      {folds && <MoreButton hidden={tags.length - visible.length} what="tags" className="rounded-chip" onToggle={() => setOpen(!open)} />}
    </div>
  );
}
