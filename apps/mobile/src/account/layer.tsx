/**
 * The account over the app (the desktop's `AccountLayer`): hands it the database, and covers
 * whatever screen is open while a step needs an answer or can't be interrupted. The state says
 * which, so a step that was cut off by closing the app comes back by itself.
 *
 * Android's Back: the question before the first upload → Cancel · a first sync or signing out →
 * leaves the app, which goes on · welcome → Open my planner · the question
 * about reminders → Not now. A first sync that can still be undone has "Not now".
 *
 * An ended session and refused changes cover nothing: the app keeps working (`alert.tsx`, Settings).
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useKeepAwake } from "expo-keep-awake";
import { type AccountState, currentAccount, plural, signOutStep, useAccount } from "@planner/app";
import { useData } from "@planner/data/react";
import { account } from "@/lib/account";
import { act } from "@/lib/act";
import { nav } from "@/lib/nav";
import { AskReminders, useAsksForReminders } from "@/notifications/ask";
import { color, font, radius, text } from "@/theme";
import { Button } from "@/ui/button";
import { showMessage } from "@/ui/snackbar";
import { Cover, leaveApp, Step, SyncLine } from "./parts";

type In<S extends AccountState["status"]> = Extract<AccountState, { status: S }>;

const Covered = createContext(false);
/** The account is over the screens. */
export const useCovered = () => useContext(Covered);

/** Around the screens, in the root layout. */
export function AccountLayer({ children }: { children: ReactNode }) {
  const data = useData();
  useEffect(() => account.attach(data), [data]);

  const state = useAccount();
  const was = useRef(state.status);
  useEffect(() => {
    if (was.current === "signing-out" && state.status === "guest") showMessage("Signed out. This phone is now without an account.");
    was.current = state.status;
  }, [state.status]);

  const downloading = state.status === "signed-in" && state.sync.firstDownload !== "done";
  /** Whose first download was seen here: greeted once it's done. */
  const [greet, setGreet] = useState<string | null>(null);
  const user = state.status === "signed-in" ? state.user.id : null;
  if (downloading && greet !== user) setGreet(user);
  else if (user === null && greet !== null) setGreet(null);

  const openPlanner = useCallback(() => {
    setGreet(null);
    nav.todo();
  }, []);

  const asksForReminders = useAsksForReminders();

  const cover =
    state.status === "confirm-upload" ? (
      <ConfirmUpload state={state} />
    ) : state.status === "signing-out" ? (
      <SigningOut state={state} />
    ) : state.status === "signed-in" && downloading ? (
      <FirstSync state={state} />
    ) : state.status === "signed-in" && greet === user ? (
      <Welcome state={state} onDone={openPlanner} />
    ) : state.status === "signed-in" && asksForReminders ? (
      <AskReminders userId={state.user.id} />
    ) : null;

  return (
    <>
      <View style={styles.fill} importantForAccessibility={cover ? "no-hide-descendants" : "auto"}>
        <Covered value={!!cover}>{children}</Covered>
      </View>
      {cover}
    </>
  );
}

/** The one confirmation before this phone's data first uploads (EDGE-CASES C1, C4). */
function ConfirmUpload({ state: { user, local } }: { state: In<"confirm-upload"> }) {
  const [answered, setAnswered] = useState(false);
  const answer = useCallback(async (accept: boolean) => {
    setAnswered(true);
    await act(account.confirmUpload(accept));
    setAnswered(false);
  }, []);
  const cancel = useCallback(() => void (answered || answer(false)), [answered, answer]);

  return (
    <Cover
      title="Upload this phone's data?"
      body={`Signed in as ${user.username}.`}
      onBack={cancel}
      actions={
        <>
          <Button variant="primary" label={`Upload to ${user.username}`} disabled={answered} onPress={() => void answer(true)} />
          <Button variant="ghost" label="Cancel" disabled={answered} onPress={cancel} />
        </>
      }
    >
      <View style={styles.counts}>
        <Count n={local.tasks} label="Tasks" />
        <Count n={local.routines} label="Routines" />
        <Count n={local.protocols} label="Protocols" />
        <Count n={local.tags} label="Tags" />
      </View>
      <Text style={[text.ui, styles.words]}>
        {`They join what ${user.username} already has, the same as a second device. Check this is your account: once uploaded, it can't be taken back.`}
      </Text>
    </Cover>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return (
    <View style={styles.count} accessible accessibilityLabel={`${n} ${label}`}>
      <Text style={styles.number}>{n.toLocaleString("en-GB")}</Text>
      <Text style={text.label}>{label}</Text>
    </View>
  );
}

/** So nothing is made twice while half the account is missing (EDGE-CASES H9–H10). */
function FirstSync({ state: { user, sync } }: { state: In<"signed-in"> }) {
  const progress = sync.firstDownload === "done" ? 1 : sync.firstDownload.progress;
  const upload = sync.firstUpload;
  const offline = sync.connection === "offline";
  const [undoing, setUndoing] = useState(false);
  // With a good connection it can be undone for a moment only: a button that comes and goes under a finger.
  const undoable = useLasts(sync.canUndo, 1_500);

  const undo = useCallback(async () => {
    setUndoing(true);
    await act(account.undoSignIn());
    setUndoing(false);
    const now = currentAccount().status;
    if (now === "guest") showMessage("Not signed in. Everything on this phone is as it was.");
    else if (now === "expired") showMessage(`Some of it was already sent, so this phone stays with ${user.username}. Sign in again to go on.`);
  }, [user.username]);

  return (
    <Cover
      title="Getting your account"
      body={
        offline
          ? "Waiting for a connection. Nothing on this phone is lost; it carries on once the connection is back."
          : `Signed in as ${user.username}. The app opens when everything has arrived. If you leave it before, it carries on when you come back.`
      }
      onBack={leaveApp}
      actions={(undoable || undoing) && <Button variant="ghost" label={undoing ? "Going back…" : "Not now"} disabled={undoing} onPress={() => void undo()} />}
    >
      {!offline && <KeepAwake />}
      <View style={styles.lines}>
        <SyncLine label="Downloading your planner" value={progress} detail={progress === null ? "" : `${Math.round(progress * 100)}%`} />
        {upload && (
          <SyncLine
            label="Uploading changes"
            value={Math.max(0, 1 - sync.pending / upload.total)}
            detail={`${Math.max(0, upload.total - sync.pending).toLocaleString("en-GB")} of ${upload.total.toLocaleString("en-GB")}`}
          />
        )}
      </View>
      {undoable && <Text style={[text.ui, styles.words]}>Nothing has been uploaded yet. “Not now” takes you back to your tasks, without the account.</Text>}
    </Cover>
  );
}

/** The screen stays on: Android cuts the download soon after it goes off. Not while waiting for a connection, which can take hours. */
function KeepAwake() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  return null;
}

/** `value`, once it has been true for this long. */
function useLasts(value: boolean, ms: number): boolean {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    if (!value) return;
    const timer = setTimeout(() => setLasted(true), ms);
    return () => {
      clearTimeout(timer);
      setLasted(false);
    };
  }, [value, ms]);
  return value && lasted;
}

/** Once, after the first download. The question about reminders comes after it. */
function Welcome({ state: { user, sync }, onDone }: { state: In<"signed-in">; onDone: () => void }) {
  return (
    <Cover
      title="You're signed in"
      body={`${user.username}'s planner is on this phone.${sync.pending > 0 ? ` ${plural(sync.pending, "change")} still uploading in the background.` : ""}`}
      onBack={onDone}
      actions={<Button variant="primary" label="Open my planner" onPress={onDone} />}
    />
  );
}

/** Its last two steps normally take a moment; after this, it says what to do. */
const SLOW_MS = 20_000;

/** Upload what's pending → end the session → delete this phone's data. There's no way back from the second. */
function SigningOut({ state }: { state: In<"signing-out"> }) {
  const [toUpload] = useState(state.step === "uploading" ? state.pending : 0);
  const [slow, setSlow] = useState(false);
  const leaving = state.step !== "uploading";
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  return (
    <Cover title="Signing out" body={`Signed in as ${state.user.username}.`} onBack={leaveApp}>
      <View style={styles.steps}>
        {toUpload > 0 && (
          <Step state={signOutStep(state, "uploading")} label={`Upload ${plural(toUpload, "change")}`} detail={leaving ? "" : `${state.pending.toLocaleString("en-GB")} left`} />
        )}
        <Step state={signOutStep(state, "server")} label="End the session" />
        <Step state={signOutStep(state, "clearing")} label="Delete this phone's data" />
      </View>
      {slow && (
        <Text accessibilityLiveRegion="polite" style={[text.ui, styles.words]}>
          This is taking too long. Close the app and open it again: it carries on from here.
        </Text>
      )}
    </Cover>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  counts: { flexDirection: "row", flexWrap: "wrap", gap: 1, marginTop: 20, borderRadius: radius.card, overflow: "hidden" },
  count: { flexGrow: 1, flexBasis: "49%", gap: 6, paddingHorizontal: 14, paddingVertical: 14, backgroundColor: color.well },
  number: { fontFamily: font.ui, fontSize: 22, lineHeight: 26, color: color.white },
  words: { marginTop: 12, color: color.secondary, lineHeight: 20 },
  lines: { marginTop: 24, gap: 24 },
  steps: { marginTop: 20, gap: 8 },
});
