/**
 * Signing in (the desktop's sign-in dialog). There's no wall: without an account the app works.
 * After the session ended it's tied to the same account ("Continue as neo"). What comes after a
 * right password (the first upload's question, the first download) is `account/layer.tsx`'s.
 */
import { type ComponentRef, type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, Pressable, StyleSheet, Text, type TextInput, View } from "react-native";
import { type AccountState, plural, removeDataText, type SignInResult, signInError, useAccount } from "@planner/app";
import { ErrorNote } from "@/account/parts";
import { account } from "@/lib/account";
import { act } from "@/lib/act";
import { goBack } from "@/lib/nav";
import { color, font, radius, text, TOUCH } from "@/theme";
import { Button } from "@/ui/button";
import { Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { AccountIcon } from "@/ui/icons";
import { showMessage } from "@/ui/snackbar";

type Expired = Extract<AccountState, { status: "expired" }>;
type Box = ComponentRef<typeof TextInput>;
type Failure = Exclude<SignInResult, { ok: true }>;

export default function SignIn() {
  const state = useAccount();
  // "Continue as" stays up while that sign-in runs, or while its data is removed under the cover.
  const [tied, setTied] = useState<Expired | null>(null);
  if (state.status === "expired" && tied !== state) setTied(state);
  else if (tied && state.status !== "expired" && state.status !== "signing-in" && state.status !== "signing-out") setTied(null);

  // Signed in: this screen is done.
  const was = useRef(state.status);
  const left = useRef(false);
  useEffect(() => {
    if ((state.status === "signed-in" || state.status === "confirm-upload") && !left.current) {
      left.current = true;
      if (state.status === "signed-in" && was.current === "signing-in" && state.sync.firstDownload === "done") {
        const { pending } = state.sync;
        showMessage(`Signed in as ${state.user.username}.${pending > 0 ? ` ${plural(pending, "change")} uploading.` : ""}`);
      }
      goBack();
    }
    was.current = state.status;
  }, [state]);

  // Closed while the server doesn't answer ("Not now", ✕ or Back): it's no longer waited for.
  useEffect(() => account.cancelSignIn, []);

  return tied ? <ContinueAs owner={tied} /> : <SignInForm />;
}

/** What both forms do on submit. The state says when it worked. */
function useSignIn() {
  const busy = useAccount().status === "signing-in";
  const [failure, setFailure] = useState<Failure | null>(null);
  const [wait, setWait] = useState(0);

  // Too many tries: counts down, and then the error goes away.
  const waiting = wait > 0;
  useEffect(() => {
    if (!waiting) return;
    const until = Date.now() + wait * 1000;
    const id = setInterval(() => {
      const rest = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setWait(rest);
      if (rest === 0) setFailure(null);
    }, 500);
    return () => clearInterval(id);
    // Only when the wait starts: it moves `wait` itself.
  }, [waiting]);

  async function submit(username: string, password: string) {
    if (busy || waiting) return;
    setFailure(null);
    const r = await account.signIn(username, password);
    if (r.ok) return;
    if (r.reason === "rate-limited") setWait(r.retryAfterSeconds);
    if (r.reason === "cancelled") return;
    setFailure(r);
    AccessibilityInfo.announceForAccessibility(signInError(r, "phone"));
  }

  const error = failure && signInError(failure.reason === "rate-limited" ? { ...failure, retryAfterSeconds: wait } : failure, "phone");
  return { submit, error, busy, waiting };
}

function SignInForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const passwordBox = useRef<Box>(null);
  const { submit, error, busy, waiting } = useSignIn();
  const ready = username.trim() !== "" && password !== "";

  function send() {
    if (ready) void submit(username, password);
  }

  return (
    <Page
      title="Sign in"
      body="Sync with your PC and get reminders."
      actions={<Submit busy={busy} disabled={waiting || !ready} onPress={send} />}
    >
      <Input
        label="Username"
        autoFocus
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect={false}
        importantForAutofill="yes"
        returnKeyType="next"
        submitBehavior="submit"
        editable={!busy}
        value={username}
        onChangeText={setUsername}
        onSubmitEditing={() => passwordBox.current?.focus()}
      />
      <Password ref={passwordBox} value={password} onChange={setPassword} onSubmit={send} busy={busy} />
      {error && <ErrorNote>{error}</ErrorNote>}
      <Text style={[text.meta, styles.note]}>No account yet? Accounts are made on the server for now.</Text>
    </Page>
  );
}

/** After the session ended. Another account means removing this one's data first. */
function ContinueAs({ owner }: { owner: Expired }) {
  const [password, setPassword] = useState("");
  const [switching, setSwitching] = useState(false);
  const { submit, error, busy, waiting } = useSignIn();
  const name = owner.user.username;

  function send() {
    if (password) void submit(name, password);
  }

  if (switching) return <UseAnother owner={owner} onBack={() => setSwitching(false)} />;
  return (
    <Page
      title={`Continue as ${name}`}
      body="Your session ended. Nothing on this phone was deleted."
      actions={<Submit busy={busy} disabled={waiting || !password} onPress={send} />}
    >
      <View style={styles.who}>
        <AccountIcon color={color.label} />
        <View style={styles.fill}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={[text.meta, styles.note]}>{owner.pending > 0 ? `${plural(owner.pending, "change")} waiting to upload` : "Everything was uploaded"}</Text>
        </View>
      </View>
      <Password autoFocus value={password} onChange={setPassword} onSubmit={send} busy={busy} />
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button variant="ghost" label="Use another account…" disabled={busy} onPress={() => setSwitching(true)} />
    </Page>
  );
}

/** Once it's removed, the state is "guest" and this screen is the normal form. */
function UseAnother({ owner, onBack }: { owner: Expired; onBack: () => void }) {
  const [asked, setAsked] = useState(false);
  const name = owner.user.username;

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  async function remove() {
    setAsked(true);
    await act(account.discardAndSignOut());
    setAsked(false);
  }

  return (
    <Page
      title="Use another account?"
      body={`This phone holds ${name}'s data.`}
      actions={
        <View style={styles.answers}>
          <Button
            variant="danger"
            label={owner.pending > 0 ? `Remove and lose ${plural(owner.pending, "change")}` : `Remove ${name}'s data`}
            disabled={asked}
            onPress={() => void remove()}
          />
          <Button variant="ghost" label="Back" disabled={asked} onPress={onBack} />
        </View>
      }
    >
      <Text style={[text.ui, styles.words]}>{removeDataText(name, owner.pending, "phone")}</Text>
    </Page>
  );
}

/** With a bad connection the answer can take half a minute: there's a way out meanwhile. */
function Submit({ busy, disabled, onPress }: { busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <>
      {busy && <Button variant="ghost" label="Not now" onPress={goBack} />}
      <Button grow variant="primary" label={busy ? "Signing in…" : "Sign in"} disabled={busy || disabled} onPress={onPress} />
    </>
  );
}

function Password({ value, onChange, onSubmit, busy, autoFocus, ref }: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  autoFocus?: boolean;
  ref?: Ref<Box>;
}) {
  const [show, setShow] = useState(false);
  return (
    <Input
      ref={ref}
      label="Password"
      autoFocus={autoFocus}
      autoComplete="current-password"
      autoCapitalize="none"
      autoCorrect={false}
      importantForAutofill="yes"
      secureTextEntry={!show}
      returnKeyType="go"
      submitBehavior="submit"
      editable={!busy}
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onSubmit}
      right={
        <Pressable accessibilityRole="button" accessibilityLabel={show ? "Hide password" : "Show password"} onPress={() => setShow(!show)} style={styles.show}>
          <Text style={[text.meta, styles.note]}>{show ? "Hide" : "Show"}</Text>
        </Pressable>
      }
    />
  );
}

function Page({ title, body, actions, children }: { title: string; body: string; actions: ReactNode; children: ReactNode }) {
  return (
    <FormScreen title={title} onClose={goBack} actions={actions}>
      <Text style={[text.ui, styles.note]}>{body}</Text>
      {children}
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: 4 },
  answers: { flex: 1, gap: 8 },
  note: { color: color.label },
  words: { color: color.secondary, lineHeight: 20 },
  who: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: radius.card, backgroundColor: color.well },
  name: { fontFamily: font.readHeavy, fontSize: 16, lineHeight: 20, color: color.white, includeFontPadding: false },
  show: { minWidth: 56, paddingRight: 12, paddingLeft: 4, height: TOUCH - 2, alignItems: "center", justifyContent: "center" },
});
