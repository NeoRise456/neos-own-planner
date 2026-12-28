import { useLive, useRepos } from "@planner/data/react";
import { nav } from "@/lib/nav";
import { PickField } from "@/ui/field";
import { ChevronRightIcon } from "@/ui/icons";

/** Settings → Tags: how many there are; it opens the tag manager. */
export function TagsSetting() {
  const { data, isLoading } = useLive(useRepos().tags.all());
  const count = isLoading ? "" : data.length === 0 ? "None yet" : `${data.length} ${data.length === 1 ? "tag" : "tags"}`;
  return <PickField label="Your tags" value={count} after={ChevronRightIcon} onPress={nav.tags} />;
}
