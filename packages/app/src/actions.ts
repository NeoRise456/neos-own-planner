/** Running a repository action from a screen, with its outcome told to the user. */
import { isDataError } from "@planner/data";

/** Shows a short message (the desktop's toast, the phone's snackbar). */
export type ShowMessage = (text: string) => void;

export interface Actions {
  /**
   * Runs a repository action; a refusal or failure becomes a message instead of an
   * unhandled error. Resolves to the result, or undefined when it failed.
   */
  act<T>(action: Promise<T>, onDone?: string | ((value: T) => void)): Promise<T | undefined>;
  /** Like `act`, for when only success matters (also for actions that return nothing): true when it worked. */
  actOk(action: Promise<unknown>, onDone?: string): Promise<boolean>;
}

/** What happened, in words. SQLite's own text is only for what nobody foresaw. */
export function failureText(e: unknown): string {
  const said = e instanceof Error ? e.message : String(e);
  if (isDataError(e)) return said;
  if (/disk is full|SQLITE_FULL|ENOSPC/i.test(said)) return "Not saved: there's no storage left. Free up some space and try again.";
  return `Something went wrong: ${said}`;
}

export function createActions(show: ShowMessage): Actions {
  async function act<T>(action: Promise<T>, onDone?: string | ((value: T) => void)): Promise<T | undefined> {
    try {
      const value = await action;
      if (typeof onDone === "string") show(onDone);
      else onDone?.(value);
      return value;
    } catch (e) {
      console.error(e);
      show(failureText(e));
      return undefined;
    }
  }

  async function actOk(action: Promise<unknown>, onDone?: string): Promise<boolean> {
    let ok = false;
    await act(action.then(() => (ok = true)), onDone);
    return ok;
  }

  return { act, actOk };
}
