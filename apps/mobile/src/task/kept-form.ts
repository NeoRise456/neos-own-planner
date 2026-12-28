/** What the task form keeps on the phone while it's being written (`useDraftKeeper`), offered by `<ContinueDraft>`. */
import type { LocalDate } from "@planner/core";
import type { FormTag, TaskDraft } from "@planner/app";

export const TASK_FORM = "task-form";

interface Written {
  draft: TaskDraft;
  tags: FormTag[];
}

export interface KeptForm extends Written {
  /** The task being edited, and its day; none = a new one. */
  id?: string;
  day?: LocalDate;
  /** What the form opened with: only what's different is saved. */
  opened: Written;
}
