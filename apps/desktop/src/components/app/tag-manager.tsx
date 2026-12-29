/**
 * Settings → Tags: every tag with how many tasks and routine entries have it. Rename in place, change the
 * color, merge two tags, delete (with Undo), or make a tag ahead of time.
 * Rules live in @planner/core (names, merging) and @planner/data (one write each).
 */
import { useEffect, useState, type KeyboardEvent } from "react";
import { normalizeTagName } from "@planner/core";
import type { TagUse } from "@planner/data";
import { useData, useLive } from "@planner/data/react";
import { act } from "@/lib/act";
import { cn } from "@/lib/cn";
import { deleteTagWarning, mergeTagWarning, newTag, tagDeleted, tagRename, tagsMerged, tagTaken, tagUsesLabel, type Tone, toneHex, useTagLock } from "@planner/app";
import { Button, IconButton } from "@/components/ui/button";
import { Input, inputBase } from "@/components/ui/field";
import { Loader } from "@/components/ui/bits";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { ConfirmDialog, TonePicker } from "./dialogs";
import { LockNote } from "./plan-lock";

export function TagManager() {
  const { repos, unavailable } = useData();
  const { data: tags, isLoading } = useLive(repos ? repos.tags.withUses() : null);
  const [name, setName] = useState("");
  const lock = useTagLock();

  if (!repos) return <p className="m-0 font-ui text-[12px] text-fg-label">{unavailable}</p>;

  async function add() {
    const next = newTag(tags, name);
    if (next.kind === "taken") toast(tagTaken(next.tag.name));
    if (next.kind !== "new") return;
    if (await act(repos!.tags.ensure(next.name, next.color))) setName("");
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Input aria-label="New tag name" placeholder="New tag name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={!normalizeTagName(name)}>
          <PlusIcon />
          Add tag
        </Button>
      </form>

      {tags.length > 0 && <LockNote lock={lock} />}

      {isLoading ? (
        <Loader label="Loading tags" />
      ) : tags.length === 0 ? (
        <p className="m-0 font-ui text-[12px] leading-[18px] text-fg-label">No tags yet. Tags you add to tasks show up here, or make one above.</p>
      ) : (
        <ul aria-label="Tags" className="m-0 flex list-none flex-col divide-y divide-ink-line p-0">
          {tags.map((t) => (
            <TagRow key={t.id} tag={t} all={tags} locked={lock !== null} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TagRow({ tag, all, locked }: { tag: TagUse; all: TagUse[]; /** Merging and deleting wait for a connection. */ locked: boolean }) {
  const { repos } = useData();
  const [name, setName] = useState(tag.name);
  /** The other tag the typed name belongs to → offer a merge. */
  const [taken, setTaken] = useState<TagUse | null>(null);
  const [merging, setMerging] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setName(tag.name);
    setTaken(null);
  }, [tag.name]);

  if (!repos) return null;

  async function saveName() {
    const next = tagRename(all, tag, name);
    if (next.kind === "same") {
      setName(tag.name);
      setTaken(null);
    } else if (next.kind === "taken") setTaken(next.tag);
    else await act(repos!.tags.rename(tag.id, next.name));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      setName(tag.name);
      setTaken(null);
      e.currentTarget.blur();
    }
  }

  async function remove() {
    const removed = await act(repos!.tags.remove(tag.id));
    if (!removed) return;
    toast(tagDeleted(tag.name, { tasks: removed.from.length, entries: removed.entries.length }), {
      action: { label: "Undo", onClick: () => void act(repos!.tags.restore(removed)) },
    });
  }

  return (
    <li className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2">
        <Popover>
          <PopoverTrigger
            aria-label={`Color of ${tag.name}`}
            title="Change the color"
            className="flex size-8 shrink-0 items-center justify-center rounded-btn border border-ink-line hover:border-fg-muted"
          >
            <span className="size-4 rounded-chip" style={{ background: toneHex(tag.color as Tone) }} />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[326px] p-3">
            <TonePicker value={tag.color as Tone} onChange={(c) => void act(repos.tags.recolor(tag.id, c))} />
          </PopoverContent>
        </Popover>
        <input
          aria-label={`Name of ${tag.name}`}
          title="Click to rename"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setTaken(null);
          }}
          onBlur={() => void saveName()}
          onKeyDown={onKeyDown}
          aria-invalid={taken ? true : undefined}
          className={cn(inputBase, "h-8 min-w-0 flex-1 border-transparent bg-transparent font-ui text-[13px] hover:border-ink-line")}
        />
        <span className="min-w-[72px] shrink-0 text-right font-ui text-[12px] whitespace-nowrap text-fg-label tabular-nums">{tagUsesLabel(tag.uses)}</span>
        <IconButton label={`Delete ${tag.name}`} tone="muted" disabled={locked} onClick={() => setDeleting(true)}>
          <TrashIcon />
        </IconButton>
      </div>

      {taken && (
        <div className="ml-10 flex flex-wrap items-center gap-2" role="alert">
          <span className="font-ui text-[12px] text-error">{tagTaken(taken.name)}</span>
          <Button size="sm" disabled={locked} onClick={() => setMerging(true)}>
            Merge into “{taken.name}”
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setName(tag.name);
              setTaken(null);
            }}
          >
            Keep “{tag.name}”
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete “${tag.name}”?`}
        body={deleteTagWarning(tag.uses)}
        confirmLabel="Delete tag"
        onConfirm={() => void remove()}
      />

      {taken && (
        <ConfirmDialog
          open={merging}
          onOpenChange={setMerging}
          variant="primary"
          title={`Merge “${tag.name}” into “${taken.name}”?`}
          body={mergeTagWarning(tag.name, tag.uses, taken.name)}
          confirmLabel="Merge"
          cancelLabel="Cancel"
          onConfirm={() =>
            void act(repos.tags.merge(tag.id, taken.id), (n) => toast(tagsMerged(n, taken.name)))
          }
        />
      )}
    </li>
  );
}
