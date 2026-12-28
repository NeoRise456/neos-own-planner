/** The account's steps against a pretend server (docs/EDGE-CASES.md C1–C13). */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type AccountBackend, type AccountState, createAccount } from "../src/index";
import { ANA, Device, NEO, PASSWORD, settle, signedInDevice } from "./device";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the first upload", () => {
  async function asked() {
    const device = await Device.new();
    await device.addTasks("Essay", "Gym");
    const app = await device.open();
    expect(app.state()).toEqual({ status: "guest" });
    expect(await app.account.signIn(" neo ", PASSWORD)).toEqual({ ok: true });
    return { device, app };
  }

  test("is asked about first, with nothing uploaded and no owner yet", async () => {
    const { device, app } = await asked();
    expect(app.state()).toEqual({ status: "confirm-upload", user: NEO, local: { tasks: 2, routines: 0, protocols: 0, tags: 0 } });
    expect(device.log).toEqual(["sign-in"]);
    expect(await device.owner()).toBeNull();
  });

  test("accepted: the data gets its owner, then it connects and counts down", async () => {
    const { device, app } = await asked();
    await app.account.confirmUpload(true);
    expect(device.log).toEqual(["sign-in", "connect"]);
    expect(await device.owner()).toMatchObject({ userId: "u1", firstUploadTotal: 2 });

    await device.upload(1);
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { firstUpload: { total: 2 }, pending: 1 } });
    await device.upload(1);
    await device.online();
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { firstUpload: null, firstDownload: "done", pending: 0, caughtUp: true } });
    expect((await device.owner())?.firstUploadTotal).toBeNull();
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
  });

  test("rejected: nothing uploaded, nothing deleted, back to no account", async () => {
    const { device, app } = await asked();
    await app.account.confirmUpload(false);
    expect(app.state()).toEqual({ status: "guest" });
    expect(device.log).toEqual(["sign-in", "sign-out"]);
    expect(device.session).toBeNull();
    expect(await device.owner()).toBeNull();
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
    expect(await device.waiting()).toBe(2);
  });

  test("closing the app at the question asks again", async () => {
    const { device } = await asked();
    const app = await device.open();
    expect(app.state()).toMatchObject({ status: "confirm-upload", user: NEO, local: { tasks: 2 } });
    expect(device.log).toEqual(["sign-in"]);
  });

  test("closing the app halfway goes on without asking, with the same total", async () => {
    const { device, app } = await asked();
    await app.account.confirmUpload(true);
    await device.upload(1);
    const later = await device.open();
    expect(later.states.map((s) => s.status)).not.toContain("confirm-upload");
    expect(later.state()).toMatchObject({ status: "signed-in", sync: { firstUpload: { total: 2 }, pending: 1 } });
  });

  test("an empty device has nothing to ask about", async () => {
    const device = await Device.new();
    const app = await device.open();
    await app.account.signIn("neo", PASSWORD);
    expect(app.state()).toMatchObject({ status: "signed-in", user: NEO, sync: { firstUpload: null, firstDownload: { progress: null } } });
    expect(await device.owner()).toMatchObject({ userId: "u1" });
  });

  test("the previous account's last sync doesn't pass for this one's first download", async () => {
    const { device, app } = await signedInDevice("Essay");
    await app.account.signOut();
    await app.account.signIn("ana", PASSWORD);
    // PowerSync still says "synced", from before.
    expect(app.state()).toMatchObject({ status: "signed-in", user: ANA, sync: { firstDownload: { progress: null }, lastSyncedAt: null } });
    await device.online();
    expect(app.state()).toMatchObject({ sync: { firstDownload: "done" } });
  });
});

describe("not now (EDGE-CASES-MOBILE P64)", () => {
  /** Signed in with data on the device, and no connection yet. */
  async function waiting(marks = true) {
    const device = await Device.new();
    device.marksFirstUpload = marks;
    await device.addTasks("Essay", "Gym");
    const app = await device.open();
    await app.account.signIn("neo", PASSWORD);
    await app.account.confirmUpload(true);
    await device.offline();
    return { device, app };
  }
  const asBefore = async (device: Device) => {
    expect(await device.owner()).toBeNull();
    expect(device.session).toBeNull();
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
    expect(await device.waiting()).toBe(2);
  };

  test("before anything left: everything as it was, and signing in asks again", async () => {
    const { device, app } = await waiting();
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { canUndo: true } });
    await app.account.undoSignIn();
    expect(app.state()).toEqual({ status: "guest" });
    await asBefore(device);
    expect(device.log).toEqual(["sign-in", "connect", "sign-out"]);

    // Any account can take it now.
    await app.account.signIn("ana", PASSWORD);
    expect(app.state()).toMatchObject({ status: "confirm-upload", user: ANA, local: { tasks: 2 } });
  });

  test("an empty device goes back too", async () => {
    const device = await Device.new();
    const app = await device.open();
    await app.account.signIn("neo", PASSWORD);
    expect(app.state()).toMatchObject({ sync: { canUndo: true } });
    await app.account.undoSignIn();
    expect(app.state()).toEqual({ status: "guest" });
    expect(await device.owner()).toBeNull();
  });

  test("not once an upload may have left, not even after closing the app", async () => {
    const { device, app } = await waiting();
    await device.uploadStarts();
    expect(app.state()).toMatchObject({ sync: { canUndo: false, pending: 2 } });
    await app.account.undoSignIn();
    expect(app.state()).toMatchObject({ status: "signed-in" });
    expect((await device.open()).state()).toMatchObject({ status: "signed-in", sync: { canUndo: false } });
    expect(device.log).not.toContain("sign-out");
  });

  test("not while something comes down, nor once it's here", async () => {
    const { device, app } = await waiting();
    await device.report({ connection: "online", progress: 0 });
    expect(app.state()).toMatchObject({ sync: { canUndo: false } });
    await device.report({ progress: null });
    expect(app.state()).toMatchObject({ sync: { canUndo: false } });
    expect(await device.owner()).toMatchObject({ undoable: false }); // the next upload waits for nothing
  });

  test.each([
    ["an upload left", (d: Device) => d.uploadStarts(false)],
    ["something came down", (d: Device) => d.db.execute("INSERT INTO ps_oplog VALUES (1)")],
    ["an empty account was received", (d: Device) => d.db.execute("INSERT INTO ps_sync_state VALUES (1)")],
  ])("if %s in that very moment, the data keeps its owner and nothing is lost", async (_, happens) => {
    const { device, app } = await waiting();
    await happens(device);
    expect(app.state()).toMatchObject({ sync: { canUndo: true } }); // it doesn't know yet
    await app.account.undoSignIn();
    expect(app.state()).toEqual({ status: "expired", user: NEO, pending: 2 });
    expect(await device.owner()).toMatchObject({ userId: "u1" });
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
    expect(device.log).not.toContain("clear");
    await app.account.signIn("neo", PASSWORD);
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { pending: 2 } });
  });

  test("closing the app halfway through it finishes on opening", async () => {
    const { device, app } = await waiting();
    device.stop("sign-out", "closes");
    void app.account.undoSignIn();
    await settle();
    expect(await device.owner()).toMatchObject({ userId: "u1" });
    expect((await device.open()).state()).toEqual({ status: "guest" });
    await asBefore(device);
  });

  test("closing the app while it waits goes on, and can still go back", async () => {
    const { device } = await waiting();
    const app = await device.open();
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { canUndo: true, firstUpload: { total: 2 } } });
    await app.account.undoSignIn();
    await asBefore(device);
  });

  test("asked twice, it's done once; failing, the data keeps its owner", async () => {
    const { device, app } = await waiting();
    await Promise.all([app.account.undoSignIn(), app.account.undoSignIn()]);
    expect(device.log.filter((s) => s === "sign-out")).toHaveLength(1);

    const other = await waiting();
    other.device.stop("sign-out", "fails");
    await other.app.account.undoSignIn();
    expect(other.app.state()).toEqual({ status: "expired", user: NEO, pending: 2 });
    expect(await other.device.tasks()).toEqual(["Essay", "Gym"]);
  });

  test("never offered by a backend that doesn't say when it uploads", async () => {
    const { device, app } = await waiting(false);
    expect(app.state()).toMatchObject({ sync: { canUndo: false } });
    await app.account.undoSignIn();
    expect(app.state()).toMatchObject({ status: "signed-in" });
    expect(await device.owner()).toMatchObject({ userId: "u1", undoable: false });
  });

  test("never after the session ended: that data may have been uploaded", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.expire();
    await device.report({ synced: false });
    await app.account.signIn("neo", PASSWORD);
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { canUndo: false } });
  });
});

describe("cancelling while the server doesn't answer", () => {
  function slow(device: Device) {
    let answer!: () => void;
    device.slowSignIn = new Promise((r) => (answer = r));
    return answer;
  }

  test("goes back at once, and the late answer changes nothing", async () => {
    const device = await Device.new();
    await device.addTasks("Essay");
    const app = await device.open();
    const answer = slow(device);
    const signingIn = app.account.signIn("neo", PASSWORD);
    await settle();
    expect(app.state()).toMatchObject({ status: "signing-in" });
    app.account.cancelSignIn();
    expect(app.state()).toEqual({ status: "guest" });
    answer();
    expect(await signingIn).toEqual({ ok: false, reason: "cancelled" });
    expect(app.state()).toEqual({ status: "guest" });
    expect(device.session).toBeNull();
  });

  test("another sign-in doesn't wait for it, nor is changed by it", async () => {
    const device = await Device.new();
    await device.addTasks("Essay");
    const app = await device.open();
    const answer = slow(device);
    const first = app.account.signIn("neo", PASSWORD);
    await settle();
    app.account.cancelSignIn();
    await app.account.signIn("ana", PASSWORD);
    answer();
    await first;
    expect(app.state()).toMatchObject({ status: "confirm-upload", user: ANA });
    app.account.cancelSignIn(); // nothing to cancel any more
    expect(app.state()).toMatchObject({ status: "confirm-upload", user: ANA });
  });

  test("after the session ended it stays ended, with what's waiting", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.expire();
    const answer = slow(device);
    const signingIn = app.account.signIn("neo", PASSWORD);
    await settle();
    await device.addTasks("Gym");
    app.account.cancelSignIn();
    expect(app.state()).toEqual({ status: "expired", user: NEO, pending: 1 });
    answer();
    await signingIn;
    expect(app.state()).toMatchObject({ status: "expired" });
  });
});

describe("signing in fails", () => {
  test("wrong password and no server leave everything as it was", async () => {
    const device = await Device.new();
    await device.addTasks("Essay");
    const app = await device.open();
    expect(await app.account.signIn("neo", "wrong")).toEqual({ ok: false, reason: "wrong-credentials" });
    expect(app.state()).toEqual({ status: "guest" });
    device.serverUp = false;
    expect(await app.account.signIn("neo", PASSWORD)).toEqual({ ok: false, reason: "unreachable" });
    expect(app.state()).toEqual({ status: "guest" });
    expect(await device.tasks()).toEqual(["Essay"]);
  });

  test("a backend that breaks is an answer, not a stuck screen", async () => {
    const device = await Device.new();
    const app = await device.open();
    device.stop("sign-in", "fails");
    expect(await app.account.signIn("neo", PASSWORD)).toEqual({ ok: false, reason: "unknown", message: "sign-in failed" });
    expect(app.state()).toEqual({ status: "guest" });
  });
});

describe("the session ends", () => {
  test("nothing is deleted, and changes keep piling up", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.expire();
    await device.addTasks("Gym");
    expect(app.state()).toEqual({ status: "expired", user: NEO, pending: 1 });
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
    expect((await device.open()).state()).toEqual({ status: "expired", user: NEO, pending: 1 });
    expect(device.log).toEqual([]);
  });

  test("the same account again uploads what was waiting, without asking", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.expire();
    await device.addTasks("Gym");
    expect(await app.account.signIn("neo", PASSWORD)).toEqual({ ok: true });
    expect(app.states.map((s) => s.status)).not.toContain("confirm-upload");
    expect(app.state()).toMatchObject({ status: "signed-in", user: NEO, sync: { pending: 1, firstDownload: "done" } });
    expect(device.log).toEqual(["sign-in", "connect"]);
  });

  test("another account is refused: the data stays, tied to its owner, and never connects", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.expire();
    await device.addTasks("Gym");
    expect(await app.account.signIn("ana", PASSWORD)).toEqual({ ok: false, reason: "other-account", owner: "neo" });
    expect(app.state()).toEqual({ status: "expired", user: NEO, pending: 1 });
    expect(device.log).toEqual(["sign-in"]);
    expect(device.session).toBeNull();
    expect(await device.owner()).toMatchObject({ userId: "u1" });
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
  });

  test("a stored session of someone else is ended, not used", async () => {
    const { device } = await signedInDevice("Essay");
    device.session = ANA;
    const app = await device.open();
    expect(app.state()).toMatchObject({ status: "expired", user: NEO });
    expect(device.log).toEqual(["sign-out"]);
    expect(await device.tasks()).toEqual(["Essay"]);
  });

  test("a stored session that can't be read counts as ended", async () => {
    const { device } = await signedInDevice("Essay");
    device.sessionUnreadable = true;
    expect((await device.open()).state()).toMatchObject({ status: "expired", user: NEO });
    expect(await device.tasks()).toEqual(["Essay"]);
  });

  test("giving it up deletes the data, waiting changes included", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.expire();
    await device.addTasks("Gym");
    await app.account.discardAndSignOut();
    expect(app.state()).toEqual({ status: "guest" });
    expect(await device.tasks()).toEqual([]);
    expect(await device.waiting()).toBe(0);
    expect(await device.owner()).toBeNull();
  });
});

describe("signing out", () => {
  test("ends the session before deleting the data", async () => {
    const { device, app } = await signedInDevice("Essay");
    expect(await app.account.signOut()).toEqual({ ok: true });
    expect(device.log).toEqual(["sign-out", "clear"]);
    expect(app.state()).toEqual({ status: "guest" });
    expect(await device.tasks()).toEqual([]);
    expect(await device.owner()).toBeNull();
  });

  test("offline with changes waiting it refuses, and loses nothing", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.offline();
    await device.addTasks("Gym", "Read");
    expect(await app.account.signOut()).toEqual({ ok: false, reason: "offline-pending", pending: 2 });
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { connection: "offline", pending: 2 } });
    expect(device.log).toEqual([]);
    expect(device.session).toEqual(NEO);
    expect(await device.tasks()).toEqual(["Essay", "Gym", "Read"]);
  });

  test("offline and forced, the waiting changes go too", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.offline();
    await device.addTasks("Gym");
    expect(await app.account.signOut({ force: true })).toEqual({ ok: true });
    expect(device.log).toEqual(["sign-out", "clear"]);
    expect(await device.tasks()).toEqual([]);
    expect(await device.waiting()).toBe(0);
  });

  test("offline with nothing waiting it just signs out", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.offline();
    expect(await app.account.signOut()).toEqual({ ok: true });
    expect(app.state()).toEqual({ status: "guest" });
  });

  test("online it uploads first, and only then leaves", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.addTasks("Gym", "Read");
    const done = app.account.signOut();
    await settle();
    expect(app.state()).toEqual({ status: "signing-out", user: NEO, step: "uploading", pending: 2 });
    await device.upload(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(app.state()).toMatchObject({ step: "uploading", pending: 1 });
    expect(device.log).toEqual([]);
    await device.upload(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(await done).toEqual({ ok: true });
    expect(device.log).toEqual(["sign-out", "clear"]);
  });

  test("losing the connection while uploading stops it, still signed in", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.addTasks("Gym", "Read");
    const done = app.account.signOut();
    await settle();
    await device.upload(1);
    await device.offline();
    await vi.advanceTimersByTimeAsync(200);
    expect(await done).toEqual({ ok: false, reason: "offline-pending", pending: 1 });
    expect(app.state()).toMatchObject({ status: "signed-in", sync: { connection: "offline" } });
    expect(device.log).toEqual([]);
  });

  test("a server that takes nothing for 30 seconds stops it too", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.addTasks("Gym");
    const done = app.account.signOut();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(app.state()).toMatchObject({ status: "signing-out" });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await done).toMatchObject({ ok: false, reason: "failed" });
    expect(app.state()).toMatchObject({ status: "signed-in" });
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
  });

  test("the session ending while uploading stops it, with nothing deleted", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.addTasks("Gym");
    const done = app.account.signOut();
    await settle();
    device.expire();
    await vi.advanceTimersByTimeAsync(200);
    expect(await done).toMatchObject({ ok: false, reason: "failed" });
    expect(app.state()).toEqual({ status: "expired", user: NEO, pending: 1 });
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
  });
});

describe("the app closes halfway through a sign-out", () => {
  test("while uploading: still signed in, nothing lost", async () => {
    const { device, app } = await signedInDevice("Essay");
    await device.addTasks("Gym");
    void app.account.signOut();
    await settle();
    const later = await device.open();
    expect(later.state()).toMatchObject({ status: "signed-in", user: NEO, sync: { pending: 1 } });
    expect(await device.tasks()).toEqual(["Essay", "Gym"]);
  });

  test.each(["sign-out", "clear"] as const)("during %s: opening it finishes the sign-out", async (step) => {
    const { device, app } = await signedInDevice("Essay");
    device.stop(step, "closes");
    void app.account.signOut();
    await settle();
    expect(app.state()).toMatchObject({ status: "signing-out" });
    expect(await device.tasks()).toEqual(["Essay"]);

    device.log = [];
    const later = await device.open();
    expect(later.states.map((s) => s.status)).not.toContain("signed-in");
    expect(device.log).toEqual(["sign-out", "clear"]);
    expect(later.state()).toEqual({ status: "guest" });
    expect(await device.tasks()).toEqual([]);
    expect(await device.owner()).toBeNull();
  });

  test("even with the session still stored, it never connects again", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.stop("sign-out", "closes");
    void app.account.signOut();
    await settle();
    device.session = NEO; // closed before the backend had forgotten it
    device.log = [];
    const later = await device.open();
    expect(device.log).toEqual(["sign-out", "clear"]);
    expect(later.state()).toEqual({ status: "guest" });
    expect(device.session).toBeNull();
  });

  test("a deletion that fails is finished the next time", async () => {
    const { device, app } = await signedInDevice("Essay");
    device.stop("clear", "fails");
    expect(await app.account.signOut()).toEqual({ ok: false, reason: "failed", message: "clear failed" });
    expect((await device.open()).state()).toEqual({ status: "guest" });
    expect(await device.tasks()).toEqual([]);
  });
});

test("refused changes are shown in words until dismissed", async () => {
  const { device, app } = await signedInDevice("Essay");
  await device.refuse("r1", "Essay");
  await device.refuse("r2", "");
  const s = app.state();
  expect(s.status === "signed-in" && s.sync.rejected.map((r) => r.what)).toEqual(["Task", "Task “Essay”"]);
  app.account.dismissRejected("r2");
  await settle();
  expect(await device.db.getAll("SELECT id FROM unsynced_changes")).toEqual([{ id: "r1" }]);
});

test("without a database there's no account to open", () => {
  let state: AccountState = { status: "loading" };
  const account = createAccount({} as AccountBackend, { get: () => state, set: (s) => (state = s) });
  account.attach({ db: null, repos: null });
  expect(state).toEqual({ status: "guest" });
});
