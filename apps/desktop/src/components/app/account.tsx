/**
 * Account screens (PLAN.md §7 "Accounts", docs/EDGE-CASES.md). Display only: every state
 * and action comes from `lib/account.ts` (the contract with the auth/sync work).
 *
 * - `AccountRow`: the account line at the foot of the sidebar, above Settings.
 * - `AccountLayer`: in the shell; holds the sign-in and sign-out dialogs and the cover
 *   shown while the first download after signing in runs.
 * - `AccountSettings`: the Account section at the top of Settings.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { create } from "zustand";
import { useNavigate } from "@tanstack/react-router";
import { useData } from "@planner/data/react";
import { clockAt, momentLocal, nowMoment, splitDateTime, todayOf } from "@planner/core";
import { account, useAccount, type AccountState, type SignInResult, type SyncState } from "@/lib/account";
import { cn } from "@/lib/cn";
import { startupLocked, turnOffStartup, useStartup } from "@/lib/startup";
import { useSettings } from "@/lib/settings";
import { Button } from "@/components/ui/button";
import { DotLogo, Loader, Progress } from "@/components/ui/bits";
import { Dialog, DialogActions, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { AccountIcon, CheckIcon } from "@/components/ui/icons";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { toast } from "@/components/ui/toast";
import { TitleBar } from "./title-bar";

/** Which account dialog is open. */
export const useAccountUi = create<{ dialog: "sign-in" | "sign-out" | null; open: (d: "sign-in" | "sign-out") => void; close: () => void }>(
  (set) => ({ dialog: null, open: (dialog) => set({ dialog }), close: () => set({ dialog: null }) }),
);

// ── Words ────────────────────────────────────────────────────────────────

/** "14:02", or "Mon 14:02" on another day, in the time zone from Settings. */
function useTimeLabel() {
  const { offset } = useSettings();
  return (iso: string) => {
    const then = clockAt(Date.parse(iso), offset);
    const { date, time } = splitDateTime(momentLocal(nowMoment(then)));
    if (date === todayOf(clockAt(Date.now(), offset))) return time;
    const day = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    return `${day} ${time}`;
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

/** The short mark next to the name in the sidebar; "" when all is well. */
function shortStatus(s: AccountState): string {
  switch (s.status) {
    case "signed-in": {
      const { sync } = s;
      if (sync.firstDownload !== "done") return "Syncing";
      if (sync.connection === "offline") return "Not connected";
      if (sync.connection === "connecting") return "Connecting";
      if (sync.pending > 0) return `Catching up · ${sync.pending}`;
      if (!sync.caughtUp) return "Catching up";
      if (sync.rejected.length > 0) return `${sync.rejected.length} refused`;
      return "";
    }
    case "expired":
      return "Session ended";
    case "signing-out":
      return "Signing out";
    case "confirm-upload":
      return "Waiting";
    default:
      return "";
  }
}

/** One plain sentence about the connection, for tooltips and Settings. */
function longStatus(sync: SyncState, time: (iso: string) => string): string {
  const last = sync.lastSyncedAt ? ` Last synced ${time(sync.lastSyncedAt)}.` : "";
  if (sync.firstDownload !== "done") return "Getting your account from the server.";
  if (sync.connection === "offline")
    return `Not connected. Tasks work as always and upload when the connection is back; routines and protocols can't be edited, and no reminders arrive.${last}`;
  if (sync.connection === "connecting") return `Connecting to the server.${last}`;
  if (sync.pending > 0) return `Uploading ${plural(sync.pending, "change")}.`;
  if (!sync.caughtUp) return "Getting the latest changes from the server.";
  return sync.lastSyncedAt ? `Synced · ${time(sync.lastSyncedAt)}` : "Synced";
}

const OFFLINE_HINT = "Not connected: tasks work as always; routines and protocols can't be edited and no reminders arrive.";

// ── Sidebar row ──────────────────────────────────────────────────────────

const rowClass =
  "flex h-9 w-full items-center gap-2.5 rounded-card px-2.5 text-left font-ui text-[13px] text-fg-label outline-none transition-colors duration-[120ms] hover:bg-ink-line-faint hover:text-fg data-[state=open]:bg-ink-line-faint data-[state=open]:text-fg";

/**
 * The account line above Settings. Without an account it's the way in ("Sign in"); with
 * one it shows the name and, only when something needs saying, a short grey mark
 * ("Not connected", "Catching up · 12", "Session ended"). Its menu has the account page
 * and Sign out.
 */
export function AccountRow() {
  const state = useAccount();
  const ui = useAccountUi();
  const navigate = useNavigate();
  const time = useTimeLabel();

  if (state.status === "loading") return null;
  if (state.status === "guest" || state.status === "signing-in") {
    return (
      <button type="button" className={rowClass} onClick={() => ui.open("sign-in")}>
        <AccountIcon />
        <span className="flex-1">Sign in</span>
      </button>
    );
  }

  const mark = shortStatus(state);
  const tip = state.status === "signed-in" ? longStatus(state.sync, time) : state.status === "expired" ? "Your session ended. Sign in again to sync and get reminders." : mark;
  return (
    <Menu>
      <MenuTrigger asChild>
        <button type="button" className={rowClass} title={tip}>
          <AccountIcon />
          <span className="min-w-0 flex-1 truncate text-fg">{state.user.username}</span>
          {mark && <span className="shrink-0 text-[11px] text-fg-label tabular-nums">{mark}</span>}
        </button>
      </MenuTrigger>
      <MenuContent side="top" align="start" sideOffset={8} className="w-[220px]">
        <div className="flex flex-col gap-1 px-2.5 pt-2 pb-2.5">
          <span className="read text-[15px] font-extrabold text-fg-white">{state.user.username}</span>
          <span className="font-ui text-[11px] leading-[15px] text-fg-label">
            {state.status === "signed-in" ? (state.sync.connection === "offline" ? OFFLINE_HINT : longStatus(state.sync, time)) : tip}
          </span>
        </div>
        <MenuSeparator />
        {state.status === "expired" && <MenuItem onSelect={() => ui.open("sign-in")}>Sign in again</MenuItem>}
        <MenuItem onSelect={() => navigate({ to: "/settings", hash: "account" })}>Account settings</MenuItem>
        {state.status === "signed-in" && (
          <>
            <MenuSeparator />
            <MenuItem onSelect={() => ui.open("sign-out")}>Sign out…</MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  );
}

// ── Shell layer ──────────────────────────────────────────────────────────

/** In the shell: hands the database to the account, and holds the dialogs and the cover. */
export function AccountLayer() {
  const data = useData();
  useEffect(() => account.attach(data), [data]);

  // Opening with the computer only exists with an account: signing out turns it off.
  const { status } = useAccount();
  const was = useRef(status);
  useEffect(() => {
    if (was.current === "signing-out" && status === "guest")
      turnOffStartup().catch(() => toast("Windows still opens NeoPlanner at startup. Turn it off in Settings → Startup."));
    was.current = status;
  }, [status]);

  return (
    <>
      <SignInDialog />
      <SignOutDialog />
      <FirstSyncCover />
    </>
  );
}

// ── Sign in ──────────────────────────────────────────────────────────────

function errorText(r: Exclude<SignInResult, { ok: true }>): string {
  switch (r.reason) {
    case "wrong-credentials":
      return "Wrong username or password.";
    case "rate-limited":
      return `Too many tries. Try again in ${r.retryAfterSeconds} s.`;
    case "unreachable":
      return "Can't reach the server. Check your connection and try again.";
    case "other-account":
      return `This PC holds ${r.owner}'s data. Sign in as ${r.owner}, or remove that data first.`;
    default:
      return r.message ?? "Something went wrong. Try again.";
  }
}

/**
 * Sign in, as a dialog over the app (there's no sign-in wall: without an account the app
 * works). Three faces, from the account state: the form; "Continue as neo" after the
 * session ended; and the one confirmation before this PC's data first uploads.
 */
function SignInDialog() {
  const state = useAccount();
  const ui = useAccountUi();
  const confirming = state.status === "confirm-upload";
  const open = ui.dialog === "sign-in" || confirming;
  // "Continue as" stays up while that sign-in runs (the state is "signing-in" meanwhile).
  const tied = useRef(false);
  if (state.status === "expired") tied.current = true;
  else if (state.status !== "signing-in") tied.current = false;

  // Signed in → this dialog is done (the cover takes over for the first download).
  const prev = useRef(state.status);
  useEffect(() => {
    if (state.status === "signed-in" && prev.current !== "signed-in" && ui.dialog === "sign-in") {
      ui.close();
      if (prev.current === "signing-in" && state.sync.firstDownload === "done") {
        toast(state.sync.pending > 0 ? `Signed in as ${state.user.username}. ${plural(state.sync.pending, "change")} uploading.` : `Signed in as ${state.user.username}.`);
      }
    }
    prev.current = state.status;
  }, [state, ui]);

  function onOpenChange(next: boolean) {
    if (next) return;
    if (confirming) void account.confirmUpload(false);
    ui.close();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {state.status === "confirm-upload" ? (
        <ConfirmUpload state={state} />
      ) : tied.current ? (
        <ContinueAs />
      ) : (
        <SignInForm />
      )}
    </Dialog>
  );
}

function useCountdown(until: number | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!until) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [until]);
  return until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
}

/** Password with a Show / Hide switch inside the field. */
function PasswordInput(props: { id: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; invalid?: boolean; describedBy?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={props.id}
        type={show ? "text" : "password"}
        autoComplete="current-password"
        autoFocus={props.autoFocus}
        spellCheck={false}
        value={props.value}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.describedBy}
        onChange={(e) => props.onChange(e.target.value)}
        className="pr-16"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-pressed={show}
        className="absolute top-1/2 right-1 h-7 -translate-y-1/2 rounded-[4px] px-2 font-ui text-[11px] text-fg-label hover:bg-ink-fill hover:text-fg"
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

/** Shared submit logic for both forms. */
function useSignIn() {
  const state = useAccount();
  const [error, setError] = useState<string | null>(null);
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null);
  const wait = useCountdown(blockedUntil);
  const busy = state.status === "signing-in";

  async function submit(username: string, password: string) {
    setError(null);
    const r = await account.signIn(username, password);
    if (r.ok) return;
    if (r.reason === "rate-limited") setBlockedUntil(Date.now() + r.retryAfterSeconds * 1000);
    setError(errorText(r));
  }
  const errorNow = wait > 0 && error?.startsWith("Too many") ? `Too many tries. Try again in ${wait} s.` : error;
  return { submit, error: errorNow, busy, blocked: wait > 0 };
}

function SubmitButton({ busy, disabled, children }: { busy: boolean; disabled: boolean; children: ReactNode }) {
  return (
    <Button type="submit" variant="primary" size="lg" disabled={disabled || busy} className="min-w-[112px]">
      {busy ? (
        <>
          <Loader cols={3} rows={3} label="Signing in" />
          Signing in…
        </>
      ) : (
        children
      )}
    </Button>
  );
}

function FormError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="m-0 rounded-btn bg-ink-well px-3 py-2.5 font-ui text-[12px] leading-[17px] text-error">
      {children}
    </p>
  );
}

function SignInForm() {
  const ui = useAccountUi();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { submit, error, busy, blocked } = useSignIn();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (username.trim() && password) void submit(username, password);
  }

  return (
    <DialogContent title="Sign in" description="Sync with your phone and get reminders." width={400}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <Field label="Username">
          {(a) => (
            <Input
              {...a}
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              disabled={busy}
              onChange={(e) => setUsername(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password">
          {(a) => <PasswordInput id={a.id} value={password} onChange={setPassword} invalid={!!error} describedBy={error ? "sign-in-error" : undefined} />}
        </Field>
        {error && <FormError id="sign-in-error">{error}</FormError>}
        <p className="m-0 font-ui text-[11px] leading-4 text-fg-label">No account yet? Accounts are made on the server for now.</p>
        <DialogActions className="mt-2">
          <Button variant="ghost" size="lg" onClick={() => ui.close()}>
            Cancel
          </Button>
          <SubmitButton busy={busy} disabled={blocked || !username.trim() || !password}>
            Sign in
          </SubmitButton>
        </DialogActions>
      </form>
    </DialogContent>
  );
}

/** After the session ended: tied to the same account. Another account means removing this one's data first. */
function ContinueAs() {
  const state = useAccount();
  const ui = useAccountUi();
  const [password, setPassword] = useState("");
  const [switching, setSwitching] = useState(false);
  const { submit, error, busy, blocked } = useSignIn();
  const user = state.status === "expired" || state.status === "signing-out" ? state.user : null;
  const pending = state.status === "expired" ? state.pending : 0;
  const name = user?.username ?? (state.status === "signing-in" ? state.username : "");

  if (switching) {
    return (
      <DialogContent title="Use another account?" description={`This PC holds ${name}'s data.`} width={420}>
        <p className="m-0 font-ui text-[12px] leading-[18px] text-fg-secondary">
          {pending > 0
            ? `${plural(pending, "change")} from ${name} ${pending === 1 ? "hasn't" : "haven't"} reached the server. Sign in as ${name} to upload ${pending === 1 ? "it" : "them"} first, or remove ${name}'s data from this PC and lose ${pending === 1 ? "it" : "them"}.`
            : `${name}'s data will be removed from this PC. It's safe on the server; signing in as ${name} again brings it back.`}
        </p>
        <DialogActions>
          <Button variant="ghost" size="lg" onClick={() => setSwitching(false)}>
            Back
          </Button>
          <Button
            variant="danger"
            size="lg"
            disabled={state.status === "signing-out"}
            onClick={() => void account.discardAndSignOut().then(() => setSwitching(false))}
          >
            {state.status === "signing-out" ? "Removing…" : pending > 0 ? `Remove and lose ${plural(pending, "change")}` : `Remove ${name}'s data`}
          </Button>
        </DialogActions>
      </DialogContent>
    );
  }

  return (
    <DialogContent title={`Continue as ${name}`} description="Your session ended. Nothing on this PC was deleted." width={400}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (password) void submit(name, password);
        }}
        className="flex flex-col gap-4"
        noValidate
      >
        <div className="flex items-center gap-3 rounded-card bg-ink-well px-3.5 py-3">
          <AccountIcon className="shrink-0 text-fg-label" />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="read truncate text-[15px] font-extrabold text-fg-white">{name}</span>
            <span className="font-ui text-[11px] text-fg-label">{pending > 0 ? `${plural(pending, "change")} waiting to upload` : "Everything was uploaded"}</span>
          </span>
        </div>
        <Field label="Password">{(a) => <PasswordInput id={a.id} autoFocus value={password} onChange={setPassword} invalid={!!error} />}</Field>
        {error && <FormError id="continue-error">{error}</FormError>}
        <button
          type="button"
          onClick={() => setSwitching(true)}
          className="self-start font-ui text-[12px] text-fg-label underline decoration-ink-line-dash underline-offset-4 hover:text-fg hover:decoration-fg-label"
        >
          Use another account…
        </button>
        <DialogActions className="mt-1">
          <Button variant="ghost" size="lg" onClick={() => ui.close()}>
            Later
          </Button>
          <SubmitButton busy={busy} disabled={blocked || !password}>
            Sign in
          </SubmitButton>
        </DialogActions>
      </form>
    </DialogContent>
  );
}

/** The one confirmation before this PC's data first uploads (EDGE-CASES C1, C4). */
function ConfirmUpload({ state }: { state: Extract<AccountState, { status: "confirm-upload" }> }) {
  const { local, user } = state;
  const cells: [number, string][] = [
    [local.tasks, "Tasks"],
    [local.routines, "Routines"],
    [local.protocols, "Protocols"],
    [local.tags, "Tags"],
  ];
  return (
    <DialogContent title="Upload this PC's data?" description={`Signed in as ${user.username}.`} width={440}>
      <div className="grid grid-cols-4 gap-px overflow-hidden rounded-card bg-ink-line-soft">
        {cells.map(([n, label]) => (
          <div key={label} className="flex flex-col gap-1.5 bg-ink-well px-3.5 py-3">
            <span className="font-ui text-[22px] leading-none text-fg-white tabular-nums">{n.toLocaleString("en-GB")}</span>
            <span className="font-ui text-[11px] tracking-[.08em] text-fg-label uppercase">{label}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 mb-0 font-ui text-[12px] leading-[18px] text-fg-secondary">
        {`They join what ${user.username} already has, the same as a second device. Check this is your account: once uploaded, it can't be taken back.`}
      </p>
      <DialogActions>
        <Button variant="ghost" size="lg" onClick={() => void account.confirmUpload(false)}>
          Cancel
        </Button>
        <Button variant="primary" size="lg" onClick={() => void account.confirmUpload(true)}>
          {`Upload to ${user.username}`}
        </Button>
      </DialogActions>
    </DialogContent>
  );
}

// ── First sync cover ─────────────────────────────────────────────────────

/**
 * Covers the app while the first download after signing in runs, so nothing is made twice
 * while half the account is missing (EDGE-CASES H9–H10). Then, once, "You're signed in"
 * with the offer to open the app when the computer starts (reminders need it running).
 */
function FirstSyncCover() {
  const state = useAccount();
  const downloading = state.status === "signed-in" && state.sync.firstDownload !== "done";
  const [welcome, setWelcome] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !downloading && state.status === "signed-in") setWelcome(true);
    if (state.status !== "signed-in") setWelcome(false);
    was.current = downloading;
  }, [downloading, state.status]);

  if (state.status !== "signed-in" || (!downloading && !welcome)) return null;
  const { sync, user } = state;

  return (
    <div role="dialog" aria-modal aria-labelledby="first-sync-title" className="absolute inset-0 z-[65] flex bg-ink-bg animate-[fade-in_.2s_ease]">
      <TitleBar />
      <div className="m-auto flex w-[380px] flex-col">
        <DotLogo className="mb-7" />
        {downloading ? (
          <>
            <h2 id="first-sync-title" className="read m-0 text-[28px] leading-[30px] font-extrabold tracking-[-.01em] text-fg-white">
              Getting your account
            </h2>
            <p className="mt-2 mb-0 font-ui text-[12px] leading-[18px] text-fg-label">
              {sync.connection === "offline"
                ? "Waiting for a connection. Nothing on this PC is lost; it carries on once the connection is back."
                : `Signed in as ${user.username}. The app opens when everything has arrived.`}
            </p>
            <div className="mt-8 flex flex-col gap-5">
              <SyncLine
                label="Downloading your planner"
                value={sync.firstDownload === "done" ? null : sync.firstDownload.progress}
                detail={sync.firstDownload === "done" || sync.firstDownload.progress === null ? "" : `${Math.round(sync.firstDownload.progress * 100)}%`}
              />
              {sync.firstUpload && (
                <SyncLine
                  label="Uploading this PC's changes"
                  value={1 - sync.pending / sync.firstUpload.total}
                  detail={`${(sync.firstUpload.total - sync.pending).toLocaleString("en-GB")} of ${sync.firstUpload.total.toLocaleString("en-GB")}`}
                />
              )}
            </div>
          </>
        ) : (
          <Welcome username={user.username} pending={sync.pending} onDone={() => setWelcome(false)} />
        )}
      </div>
    </div>
  );
}

/** `value` null = not known: only the moving dots, no bar (an empty one reads as stuck). */
function SyncLine({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 font-ui text-[12px]">
        <span className="flex items-center gap-2.5 text-fg">
          {value !== null && value >= 1 ? <CheckIcon className="text-fg-white" /> : <Loader cols={3} rows={3} label={label} />}
          {label}
        </span>
        <span className="text-fg-label tabular-nums">{detail}</span>
      </div>
      {value !== null && <Progress value={value * 100} label={label} />}
    </div>
  );
}

/** Once, after the first sign-in: reminders need the app running, so offer to start it with Windows. */
function Welcome({ username, pending, onDone }: { username: string; pending: number; onDone: () => void }) {
  const { on, failed, change } = useStartup();

  return (
    <>
      <h2 id="first-sync-title" className="read m-0 text-[28px] leading-[30px] font-extrabold tracking-[-.01em] text-fg-white">
        You're signed in
      </h2>
      <p className="mt-2 mb-0 font-ui text-[12px] leading-[18px] text-fg-label">
        {`${username}'s planner is on this PC.`}
        {pending > 0 ? ` ${plural(pending, "change")} still uploading in the background.` : ""}
      </p>
      <div className="mt-7 flex flex-col gap-3 rounded-tile bg-ink-raised p-4">
        <span className="font-ui text-[13px] text-fg">Open when the computer starts?</span>
        <span className="font-ui text-[12px] leading-[17px] text-fg-label">
          Reminders only arrive while NeoPlanner is running. It starts hidden in the tray.
          {startupLocked && ` ${startupLocked}`}
        </span>
        {on ? (
          <span className="flex items-center gap-2 font-ui text-[12px] text-fg">
            <CheckIcon className="text-fg-white" /> On. Change it in Settings → Startup.
          </span>
        ) : (
          <div className="flex items-center gap-3">
            <Button size="lg" disabled={startupLocked !== null || on === null} onClick={() => void change(true)}>
              Turn on
            </Button>
            {failed && (
              <span role="alert" className="font-ui text-[12px] text-error">
                Windows didn't accept the change. Try again.
              </span>
            )}
          </div>
        )}
      </div>
      <Button variant="primary" size="xl" className="mt-8 self-start" onClick={onDone}>
        Open my planner
      </Button>
    </>
  );
}

// ── Sign out ─────────────────────────────────────────────────────────────

/**
 * Sign out: upload what's pending → end the session → delete this PC's data. Offline with
 * changes waiting it stops and offers to sign out anyway, losing them (EDGE-CASES C10–C11).
 */
function SignOutDialog() {
  const state = useAccount();
  const ui = useAccountUi();
  const running = state.status === "signing-out" && ui.dialog === "sign-out";
  const open = ui.dialog === "sign-out" && (state.status === "signed-in" || running);
  const [blocked, setBlocked] = useState<number | null>(null);
  const [started, setStarted] = useState<{ pending: number; forced: boolean } | null>(null);

  useEffect(() => {
    if (!open) {
      setBlocked(null);
      setStarted(null);
    }
  }, [open]);
  useEffect(() => {
    if (state.status === "guest" && ui.dialog === "sign-out") {
      ui.close();
      toast("Signed out. This PC is now without an account.");
    }
  }, [state.status, ui]);

  async function go(force: boolean) {
    if (state.status !== "signed-in") return;
    setStarted({ pending: force ? 0 : state.sync.pending, forced: force });
    const r = await account.signOut({ force });
    if (!r.ok) {
      setStarted(null);
      if (r.reason === "offline-pending") setBlocked(r.pending);
      else toast(r.message);
    }
  }

  const name = state.status === "signed-in" || state.status === "signing-out" ? state.user.username : "";
  const sync = state.status === "signed-in" ? state.sync : null;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !running && ui.close()}>
      {running && started ? (
        <DialogContent title="Signing out" description={`Signed in as ${name}.`} width={420}>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            <Step
              state={stepState(state, "uploading")}
              label={
                started.forced
                  ? "Skip the changes not uploaded"
                  : started.pending === 0
                    ? "Everything is uploaded"
                    : `Upload ${plural(started.pending, "change")}`
              }
              detail={state.status === "signing-out" && state.step === "uploading" ? `${state.pending} left` : ""}
            />
            <Step state={stepState(state, "server")} label="End the session" />
            <Step state={stepState(state, "clearing")} label="Delete this PC's data" />
          </ol>
        </DialogContent>
      ) : blocked !== null ? (
        <DialogContent title="Can't upload right now" description="No connection." width={420}>
          <p className="m-0 font-ui text-[12px] leading-[18px] text-fg-secondary">
            {`${plural(blocked, "change")} on this PC ${blocked === 1 ? "hasn't" : "haven't"} reached the server. Connect and sign out again, or sign out now and lose ${blocked === 1 ? "it" : "them"} for good.`}
          </p>
          <DialogActions>
            <Button variant="ghost" size="lg" onClick={() => ui.close()}>
              Close
            </Button>
            <Button variant="danger" size="lg" onClick={() => void go(true)}>
              {`Sign out and lose ${plural(blocked, "change")}`}
            </Button>
          </DialogActions>
        </DialogContent>
      ) : (
        <DialogContent title="Sign out?" description={`Signed in as ${name}.`} width={420}>
          <div className="flex flex-col gap-3 font-ui text-[12px] leading-[18px] text-fg-secondary">
            <p className="m-0">
              This PC's planner is deleted once it has reached the server. Your account keeps it: signing in again brings it back. Without an account this PC gets no reminders.
            </p>
            {sync && sync.pending > 0 && (
              <p className="m-0 text-fg">{sync.connection === "online" ? `${plural(sync.pending, "change")} ${sync.pending === 1 ? "uploads" : "upload"} first.` : `${plural(sync.pending, "change")} ${sync.pending === 1 ? "hasn't" : "haven't"} uploaded yet, and there's no connection.`}</p>
            )}
            {sync && sync.rejected.length > 0 && (
              <p className="m-0 text-fg">{`${plural(sync.rejected.length, "change")} the server refused will be lost too.`}</p>
            )}
          </div>
          <DialogActions>
            <Button variant="ghost" size="lg" onClick={() => ui.close()}>
              Cancel
            </Button>
            <Button variant="danger" size="lg" onClick={() => void go(false)}>
              Sign out
            </Button>
          </DialogActions>
        </DialogContent>
      )}
    </Dialog>
  );
}

type StepState = "done" | "now" | "next";
const ORDER = ["uploading", "server", "clearing"] as const;
function stepState(s: AccountState, step: (typeof ORDER)[number]): StepState {
  if (s.status !== "signing-out") return s.status === "guest" ? "done" : "next";
  const at = ORDER.indexOf(s.step);
  const me = ORDER.indexOf(step);
  return me < at ? "done" : me === at ? "now" : "next";
}

function Step({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  return (
    <li className="flex h-9 items-center gap-3 rounded-card bg-ink-well px-3 font-ui text-[12px]">
      <span className="flex size-4 items-center justify-center">
        {state === "done" ? <CheckIcon className="text-fg-white" /> : state === "now" ? <Loader cols={3} rows={3} label={label} /> : <span className="size-1.5 rounded-[1px] border border-ink-line-dash" />}
      </span>
      <span className={cn("flex-1", state === "next" ? "text-fg-label" : "text-fg")}>{label}</span>
      {detail && <span className="text-fg-label tabular-nums">{detail}</span>}
    </li>
  );
}

// ── Settings → Account ───────────────────────────────────────────────────

/** The panel of Settings → Account. */
export function AccountSettings() {
  const state = useAccount();
  const ui = useAccountUi();
  const time = useTimeLabel();

  if (state.status === "loading") return <Loader label="Loading the account" />;

  if (state.status === "guest" || state.status === "signing-in") {
    return (
      <div className="flex items-center justify-between gap-6">
        <span className="flex flex-col gap-1">
          <span className="font-ui text-[13px] text-fg">No account on this PC</span>
          <span className="font-ui text-[12px] leading-[17px] text-fg-label">Your planner stays on this PC only: no reminders, no backup.</span>
        </span>
        <Button variant="primary" size="lg" onClick={() => ui.open("sign-in")}>
          Sign in
        </Button>
      </div>
    );
  }

  const name = state.user.username;
  const line =
    state.status === "signed-in"
      ? longStatus(state.sync, time)
      : state.status === "expired"
        ? state.pending > 0
          ? `Session ended · ${plural(state.pending, "change")} waiting to upload`
          : "Session ended"
        : state.status === "signing-out"
          ? "Signing out…"
          : "Waiting for your answer";

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-6">
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-card bg-ink-fill text-fg-secondary">
            <AccountIcon size={18} />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="read truncate text-[18px] leading-[22px] font-extrabold text-fg-white">{name}</span>
            <span className="font-ui text-[12px] leading-[17px] text-fg-label">{line}</span>
          </span>
        </span>
        {state.status === "signed-in" && (
          <Button size="lg" onClick={() => ui.open("sign-out")}>
            Sign out…
          </Button>
        )}
        {state.status === "expired" && (
          <Button variant="primary" size="lg" onClick={() => ui.open("sign-in")}>
            Sign in again
          </Button>
        )}
      </div>

      {state.status === "signed-in" && state.sync.rejected.length > 0 && (
        <div className="mt-5 border-t border-ink-line-soft pt-5">
          <span className="font-ui text-[11px] tracking-[.08em] text-fg-label uppercase">Refused by the server</span>
          <p className="mt-1.5 mb-3 font-ui text-[12px] leading-[17px] text-fg-label">
            These changes couldn't be saved on the server, so they were set aside to let the rest upload. They are not in your account.
          </p>
          <ul className="m-0 flex list-none flex-col divide-y divide-ink-line-faint p-0">
            {state.sync.rejected.map((r) => (
              <li key={r.id} className="flex items-center gap-4 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="read truncate text-[14px] font-semibold text-fg">{r.what}</span>
                  <span className="font-ui text-[12px] text-fg-label">{r.reason}</span>
                </span>
                <span className="shrink-0 font-ui text-[11px] text-fg-label tabular-nums">{time(r.at)}</span>
                <Button variant="ghost" size="sm" onClick={() => account.dismissRejected(r.id)}>
                  Dismiss
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Settings' description beside the Account panel. */
export function useAccountDescription(): string {
  const state = useAccount();
  if (state.status === "guest" || state.status === "signing-in" || state.status === "loading")
    return "Sign in to sync your planner with your phone and get reminders. Without an account, everything stays on this PC.";
  return "Your planner syncs with the server and your other devices. Signing out deletes this PC's copy; your account keeps it.";
}
