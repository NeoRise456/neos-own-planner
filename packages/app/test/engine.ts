/**
 * A pretend PowerSync database for the connector's tests: real SQLite (the data package's test
 * database) with an upload queue, and a connection that behaves like the SDK's
 * (`@powersync/shared-internals` 1.6): `connect` waits until connected or a first failure,
 * `disconnect` waits for the work in progress, a failure is tried again after 5 s, uploads run on
 * connecting and at every change while connected, and one is never started before the last ended.
 */
import { runQuery } from "@planner/data";
import { LOCAL_TABLES, TABLES } from "@planner/data/schema";
import { type TestDb, testDb } from "../../data/test/sqlite";
import { type EngineStatus, type QueuedChange, type SyncConnector, type SyncDb, TRACK_PREVIOUS } from "../src/index";

type Change = { op: "PUT" | "PATCH" | "DELETE"; table: string; id: string; data?: Record<string, unknown> };

export interface Engine extends TestDb, SyncDb {
  /** The PowerSync Service answers. */
  serviceUp: boolean;
  /** Each completed part of the queue, by the last change's number. */
  completed: number[];
  /** The next completion fails, as if the app died right before it. */
  failNextComplete: boolean;
  /** One transaction of local changes: applied here and queued. */
  write(...changes: Change[]): Promise<void>;
  /** From now on every write is queued, as PowerSync's views do: for the real repositories. */
  record(): Promise<void>;
  /** What's waiting, as "table/id". */
  waiting(): Promise<string[]>;
  /** The connection breaks by itself. */
  breakOff(error?: Error): void;
  setStatus(status: Partial<Omit<EngineStatus, "syncStreams">> & { lastSyncedAt?: number | null; progress?: [done: number, total: number] | null }): void;
  /** Something of the connection is still running. */
  running(): boolean;
  /** Calls that connected or disconnected. */
  calls: string[];
}

export async function engine(retryMs = 5_000): Promise<Engine> {
  const db = testDb();
  await db.execute("CREATE TABLE ps_crud (id INTEGER PRIMARY KEY AUTOINCREMENT, tx_id INTEGER, data TEXT)");

  let status: EngineStatus = { connected: false, downloadError: undefined, syncStreams: [] };
  let last: number | null = null;
  const statusListeners = new Set<(s: EngineStatus) => void>();
  const queueListeners = new Set<() => void>();
  const watchers = new Set<() => void>();
  const changed = () => {
    for (const l of [...queueListeners, ...watchers]) l();
  };

  interface Connection {
    stop: AbortController;
    breakOff: (e?: Error) => void;
    done: Promise<unknown>;
  }
  let connection: Connection | null = null;

  const until = (signal: AbortSignal, ms: number) =>
    new Promise<void>((resolve) => {
      if (signal.aborted) return resolve();
      const timer = setTimeout(resolve, ms);
      signal.addEventListener("abort", () => (clearTimeout(timer), resolve()));
    });

  function open(connector: SyncConnector): { connection: Connection; first: Promise<void> } {
    const stop = new AbortController();
    const { signal } = stop;
    let uploading: Promise<void> | null = null;
    let settle!: () => void;
    const first = new Promise<void>((r) => (settle = r));
    signal.addEventListener("abort", settle);

    const self: Connection = { stop, breakOff: () => {}, done: Promise.resolve() };

    async function uploadAll() {
      while (!signal.aborted && (await out.waiting()).length > 0) {
        try {
          await connector.uploadData();
        } catch {
          await until(signal, retryMs);
          if (!status.connected) return;
        }
      }
      if (!signal.aborted && status.connected) synced();
    }
    const upload = () => (uploading ??= uploadAll().finally(() => (uploading = null)));
    queueListeners.add(upload);

    async function download() {
      let credentials: unknown = null;
      while (!signal.aborted) {
        try {
          credentials ??= await connector.fetchCredentials();
          if (!out.serviceUp) throw new Error("The service didn't answer.");
          if (signal.aborted) break;
          const broken = new Promise<Error | undefined>((resolve) => {
            self.breakOff = resolve;
            signal.addEventListener("abort", () => resolve(undefined));
          });
          out.setStatus({ connected: true });
          settle();
          void upload();
          const error = await broken;
          if (error) throw error;
        } catch (e) {
          if (!signal.aborted) out.setStatus({ connected: false, downloadError: e });
        }
        settle();
        if (!signal.aborted) out.setStatus({ connected: false });
        await until(signal, retryMs);
      }
      out.setStatus({ connected: false });
    }

    self.done = Promise.all([download(), upload()]).then(async () => {
      queueListeners.delete(upload);
      await uploading;
    });
    return { connection: self, first };
  }

  /** Everything received, now that nothing is waiting. */
  const synced = () => out.setStatus({ downloadError: undefined, lastSyncedAt: Math.max(Date.now(), (last ?? 0) + 1) });

  async function disconnect() {
    const was = connection;
    connection = null;
    was?.stop.abort();
    await was?.done;
  }

  const out: Engine = Object.assign(db, {
    serviceUp: true,
    completed: [] as number[],
    failNextComplete: false,
    calls: [] as string[],

    get currentStatus() {
      return status;
    },
    registerListener(l: { statusChanged(s: EngineStatus): void }) {
      statusListeners.add(l.statusChanged);
      return () => void statusListeners.delete(l.statusChanged);
    },
    onChange(handler: { onChange(event: unknown): void }) {
      const l = () => handler.onChange({ changedTables: ["ps_crud"] });
      watchers.add(l);
      return () => void watchers.delete(l);
    },

    async connect(connector: SyncConnector) {
      out.calls.push("connect");
      const before = disconnect();
      await before;
      const next = open(connector);
      connection = next.connection;
      await next.first;
    },
    async disconnect() {
      out.calls.push("disconnect");
      await disconnect();
    },
    async disconnectAndClear() {
      await out.disconnect();
      for (const table of ["ps_crud", ...Object.keys({ ...TABLES, ...LOCAL_TABLES })]) await db.execute(`DELETE FROM ${table}`);
      last = null;
      out.setStatus({ downloadError: undefined });
      changed();
    },

    getCrudTransactions: () => ({
      [Symbol.asyncIterator]() {
        let after = 0;
        return {
          async next() {
            const all = await db.getAll<{ id: number; tx_id: number; data: string }>("SELECT * FROM ps_crud WHERE id > ? ORDER BY id", [after]);
            const crud: QueuedChange[] = all
              .filter((r) => r.tx_id === all[0]!.tx_id)
              .map((r) => ({ clientId: r.id, ...(JSON.parse(r.data) as Omit<QueuedChange, "clientId">) }));
            if (crud.length === 0) return { done: true as const, value: null };
            const upTo = (after = crud.at(-1)!.clientId);
            const complete = async () => {
              if (out.failNextComplete) {
                out.failNextComplete = false;
                throw new Error("The app died.");
              }
              await db.execute("DELETE FROM ps_crud WHERE id <= ?", [upTo]);
              out.completed.push(upTo);
              changed();
            };
            return { done: false as const, value: { crud, complete } };
          },
        };
      },
    }),

    query: ((query: Parameters<typeof runQuery>[1]) => ({
      differentialWatch: () => ({
        registerListener: (l: { onStateChange(s: unknown): void }) => {
          const run = async () => l.onStateChange({ data: await runQuery(db, query), isLoading: false, error: null });
          watchers.add(() => void run());
          void run();
        },
      }),
    })) as unknown as SyncDb["query"],

    async write(...changes: Change[]) {
      const tx = (await db.getOptional<{ n: number }>("SELECT coalesce(max(tx_id), 0) + 1 AS n FROM ps_crud"))!.n;
      await db.writeTransaction(async (t) => {
        for (const { op, table, id, data = {} } of changes) {
          const names = Object.keys(data);
          const values = Object.values(data) as (string | number | null)[];
          if (op === "DELETE") await t.execute(`DELETE FROM ${table} WHERE id = ?`, [id]);
          else if (op === "PATCH") await t.execute(`UPDATE ${table} SET ${names.map((n) => `${n} = ?`).join(", ")} WHERE id = ?`, [...values, id]);
          else await t.execute(`INSERT INTO ${table} (${["id", ...names].join(", ")}) VALUES (?${", ?".repeat(names.length)})`, [id, ...values]);
          const opData = op === "DELETE" ? undefined : data;
          await t.execute("INSERT INTO ps_crud (tx_id, data) VALUES (?, ?)", [tx, JSON.stringify({ op, table, id, opData })]);
        }
      });
      changed();
    },
    async record() {
      await db.execute("CREATE TABLE tx (n INTEGER)");
      await db.execute("INSERT INTO tx VALUES (0)");
      const queue = (op: string, table: string, row: string, columns: string, before = "") =>
        `INSERT INTO ps_crud (tx_id, data) VALUES ((SELECT n FROM tx), json_object('op', '${op}', 'table', '${table}', 'id', ${row}.id, 'opData',
          (SELECT json(json_group_object(k, v)) FROM (${columns}))${before}));`;
      for (const [table, columns] of Object.entries(TABLES)) {
        const names = Object.keys(columns);
        const set = names.map((n) => `SELECT '${n}' AS k, NEW.${n} AS v WHERE NEW.${n} IS NOT NULL`).join(" UNION ALL ");
        // An update carries the columns that changed, also the ones now empty.
        const changes = names.map((n) => `SELECT '${n}' AS k, NEW.${n} AS v WHERE NEW.${n} IS NOT OLD.${n}`).join(" UNION ALL ");
        await db.execute(`CREATE TRIGGER put_${table} AFTER INSERT ON ${table} BEGIN ${queue("PUT", table, "NEW", set)} END`);
        const tracked = TRACK_PREVIOUS[table]?.columns.map((n) => `'${n}', OLD.${n}`).join(", ");
        const before = tracked ? `, 'previousValues', json_object(${tracked})` : "";
        await db.execute(`CREATE TRIGGER patch_${table} AFTER UPDATE ON ${table} BEGIN ${queue("PATCH", table, "NEW", changes, before)} END`);
        await db.execute(`CREATE TRIGGER del_${table} AFTER DELETE ON ${table} BEGIN
          INSERT INTO ps_crud (tx_id, data) VALUES ((SELECT n FROM tx), json_object('op', 'DELETE', 'table', '${table}', 'id', OLD.id)); END`);
      }
      const inTransaction = db.writeTransaction;
      out.writeTransaction = (fn) =>
        inTransaction(async (tx) => {
          await tx.execute("UPDATE tx SET n = n + 1");
          return fn(tx);
        }).finally(changed);
    },
    async waiting() {
      return (await db.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")).map((r) => {
        const { table, id } = JSON.parse(r.data) as QueuedChange;
        return `${table}/${id}`;
      });
    },
    breakOff: (error?: Error) => connection?.breakOff(error),
    running: () => connection !== null,
    setStatus({ lastSyncedAt, progress, ...rest }: Parameters<Engine["setStatus"]>[0]) {
      if (lastSyncedAt !== undefined) last = lastSyncedAt;
      const stream = {
        subscription: { name: "my_data", lastSyncedAt: last === null ? null : new Date(last) },
        progress: progress ? { totalOperations: progress[1], downloadedFraction: progress[0] / progress[1] } : null,
      };
      status = { ...status, ...rest, syncStreams: [stream] };
      for (const l of [...statusListeners]) l(status);
    },
  }) as unknown as Engine;
  // `Object.assign` reads getters once: this one has to stay live.
  Object.defineProperty(out, "currentStatus", { get: () => status });
  return out;
}

export const task = (id: string, data: Record<string, unknown> = {}): Change => ({ op: "PUT", table: "tasks", id, data: { title: id, ...data } });
