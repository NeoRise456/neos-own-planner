/**
 * A pretend device and server for the account's steps: the database is real SQLite (the data
 * package's test database), the backend is a fake that keeps the promises of `AccountBackend`
 * and writes down what it was asked. `open()` starts the app; calling it again is closing the
 * app at that moment and opening it later, with whatever had been saved by then.
 */
import { localAccount, runQuery } from "@planner/data";
import type { DataContextValue } from "@planner/data/react";
import { LOCAL_TABLES, TABLES } from "@planner/data/schema";
import { type TestDb, testDb } from "../../data/test/sqlite";
import {
  type AccountActions,
  type AccountBackend,
  type AccountDb,
  type AccountListener,
  type AccountState,
  type AccountUser,
  type SyncReport,
  createAccount,
} from "../src/index";

export const NEO: AccountUser = { id: "u1", username: "neo" };
export const ANA: AccountUser = { id: "u2", username: "ana" };
export const PASSWORD = "right";
const USERS = [NEO, ANA];

type Step = "sign-in" | "connect" | "sign-out" | "clear";

export interface App {
  account: AccountActions;
  state(): AccountState;
  /** Every state it went through, in order. */
  states: AccountState[];
}

export class Device {
  readonly db: TestDb & AccountDb;
  /** Kept between openings, like the credential store. */
  session: AccountUser | null = null;
  serverUp = true;
  /** The session can't be read (a locked credential store). */
  sessionUnreadable = false;
  /** What was done, in order: the backend's calls and the deletion of the data. */
  log: string[] = [];

  /** The backend promises to say when the first upload leaves, as the phone's does. */
  marksFirstUpload = true;
  /** The server takes this long to answer a sign-in. */
  slowSignIn: Promise<void> | null = null;

  private listener: AccountListener | null = null;
  private watchers: (() => Promise<void>)[] = [];
  private last: SyncReport = { connection: "offline", caughtUp: false, synced: false, progress: null, pending: 0, lastSyncedAt: null };
  private stopped = new Map<Step, "closes" | "fails">();

  private constructor() {
    this.db = Object.assign(testDb(), {
      query: ((query: Parameters<typeof runQuery>[1]) => ({
        differentialWatch: () => ({
          registerListener: (l: { onStateChange(s: unknown): void }) => {
            const run = async () => l.onStateChange({ data: await runQuery(this.db, query), isLoading: false, error: null });
            this.watchers.push(run);
            void run();
          },
        }),
      })) as unknown as AccountDb["query"],
      disconnectAndClear: async () => {
        await this.step("clear");
        for (const table of ["ps_crud", "ps_oplog", "ps_sync_state", ...Object.keys({ ...TABLES, ...LOCAL_TABLES })]) await this.db.execute(`DELETE FROM ${table}`);
        this.last = { ...this.last, connection: "offline", caughtUp: false, pending: 0 };
      },
    });
  }

  static async new(): Promise<Device> {
    const device = new Device();
    await device.db.execute("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY, data TEXT)");
    await device.db.execute("CREATE TABLE ps_oplog (op_id INTEGER)");
    await device.db.execute("CREATE TABLE ps_sync_state (priority INTEGER)");
    return device;
  }

  // ── What happens on it ──

  async addTasks(...titles: string[]) {
    for (const title of titles) {
      await this.db.execute("INSERT INTO tasks (id, title) VALUES (?, ?)", [title, title]);
      await this.db.execute("INSERT INTO ps_crud (data) VALUES (?)", [title]);
    }
    await this.report();
  }

  /** The server took this many of the waiting changes. */
  async upload(count: number) {
    await this.uploadStarts();
    await this.db.execute("DELETE FROM ps_crud WHERE id IN (SELECT id FROM ps_crud ORDER BY id LIMIT ?)", [count]);
    await this.report();
  }

  /** A request leaves for the first time. `told`: the account's steps already know. */
  async uploadStarts(told = true) {
    if (!(await this.owner())?.undoable) return;
    await localAccount(this.db).claimIsFinal();
    if (told) this.listener?.uploadStarts();
  }

  /** PowerSync tells how it's going. `pending` is always counted. */
  async report(status: Partial<Omit<SyncReport, "pending">> = {}) {
    this.last = { ...this.last, ...status, pending: await this.waiting() };
    this.listener?.report(this.last);
  }

  online = () => this.report({ connection: "online", caughtUp: true, synced: true, lastSyncedAt: Date.UTC(2026, 11, 27) });
  offline = () => this.report({ connection: "offline", caughtUp: false });

  expire() {
    this.session = null;
    this.listener?.expired();
  }

  async refuse(id: string, title: string) {
    await this.db.execute(
      `INSERT INTO unsynced_changes (id, table_name, row_id, title, reason, refused_at)
       VALUES (?, 'tasks', ?, ?, 'The deadline is before the start.', '2026-12-27T10:00:00.000Z')`,
      [id, id, title],
    );
    for (const run of this.watchers) await run();
  }

  /** From now until reopened: the app closes while this step runs (it never answers), or the step fails. */
  stop(step: Step, how: "closes" | "fails") {
    this.stopped.set(step, how);
  }

  // ── What's on it ──

  async waiting() {
    return Number((await this.db.getOptional<{ n: number }>("SELECT count(*) AS n FROM ps_crud"))?.n);
  }
  tasks = async () => (await this.db.getAll<{ title: string }>("SELECT title FROM tasks ORDER BY title")).map((t) => t.title);
  owner = () => localAccount(this.db).owner();

  // ── The app ──

  async open(): Promise<App> {
    this.stopped.clear();
    this.watchers = [];
    this.last = { ...this.last, connection: "offline", caughtUp: false };
    const states: AccountState[] = [{ status: "loading" }];
    const state = () => states[states.length - 1]!;
    const account = createAccount(this.backend(), { get: state, set: (s) => void states.push(s) });
    account.attach({ db: this.db, repos: null } as DataContextValue);
    await settle();
    return { account, state, states };
  }

  private async step(name: Step) {
    this.log.push(name);
    const how = this.stopped.get(name);
    if (how === "closes") await new Promise(() => {});
    if (how === "fails") throw new Error(`${name} failed`);
  }

  private backend(): AccountBackend {
    return {
      marksFirstUpload: this.marksFirstUpload,
      follow: async (_db, listener) => {
        this.listener = listener;
        await this.report();
      },
      openSession: async () => {
        if (this.sessionUnreadable) throw new Error("locked");
        return this.session;
      },
      signIn: async ({ username, password, owner, stop }) => {
        await this.step("sign-in");
        const answers = this.slowSignIn;
        this.slowSignIn = null;
        await answers;
        if (stop.aborted) return { result: "cancelled" };
        if (!this.serverUp) return { result: "unreachable" };
        const user = USERS.find((u) => u.username === username.toLowerCase());
        if (!user || password !== PASSWORD) return { result: "wrong-credentials" };
        if (owner && owner !== user.id) return { result: "other-account" };
        this.session = user;
        return { result: "ok", user };
      },
      connect: async () => {
        await this.step("connect");
        const owner = await this.owner();
        if (!this.session || owner?.userId !== this.session.id) throw new Error("Connected data that isn't this session's.");
        await this.report({ connection: "connecting" });
      },
      signOut: async (db) => {
        this.session = null;
        await this.step("sign-out");
        if (db) await this.report({ connection: "offline", caughtUp: false });
      },
    };
  }
}

/** Lets everything that isn't waiting for a timer finish. */
export async function settle() {
  for (let i = 0; i < 200; i++) await Promise.resolve();
}

/** Signed in as neo and in step with the server, holding these tasks. */
export async function signedInDevice(...titles: string[]): Promise<{ device: Device; app: App }> {
  const device = await Device.new();
  const app = await device.open();
  await app.account.signIn("neo", PASSWORD);
  await device.addTasks(...titles);
  await device.upload(titles.length);
  await device.online();
  device.log = [];
  return { device, app };
}
