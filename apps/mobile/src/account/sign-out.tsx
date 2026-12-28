import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { currentAccount, plural, signOutBlockedText, signOutPendingText, useAccount } from "@planner/app";
import { account } from "@/lib/account";
import { color, text } from "@/theme";
import { Button } from "@/ui/button";
import { Picker, useSheetClose } from "@/ui/sheet";
import { showMessage } from "@/ui/snackbar";
import { ErrorNote } from "./parts";

/**
 * Asks before signing out. Offline with changes waiting it stops, and offers to go on and lose
 * them (EDGE-CASES C10–C11). Its steps are shown by `layer.tsx`, over everything.
 */
export function SignOut({ onClosed }: { onClosed: () => void }) {
  // What's asked may stop making sense underneath: it worked, or the session ended.
  const { status } = useAccount();
  const over = status !== "signed-in" && status !== "signing-out";
  useEffect(() => {
    if (over) onClosed();
  }, [over, onClosed]);
  return (
    <Picker label="Sign out" onClosed={onClosed}>
      <Question />
    </Picker>
  );
}

function Question() {
  const state = useAccount();
  const close = useSheetClose();
  /** Changes that couldn't go up. */
  const [blocked, setBlocked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);

  async function go(force: boolean) {
    setAsked(true);
    setError(null);
    const r = await account.signOut({ force });
    setAsked(false);
    if (r.ok) return;
    if (r.reason === "offline-pending") setBlocked(r.pending);
    else if (currentAccount().status === "expired") showMessage(r.message);
    else setError(r.message);
  }

  if (blocked !== null) {
    return (
      <View style={styles.body}>
        <Text style={text.body}>Can't upload right now</Text>
        <Text style={[text.ui, styles.words]}>{signOutBlockedText(blocked, "phone")}</Text>
        <Button variant="danger" label={`Sign out and lose ${plural(blocked, "change")}`} disabled={asked} onPress={() => void go(true)} />
        <Button variant="ghost" label="Not now" onPress={() => close()} />
      </View>
    );
  }

  const sync = state.status === "signed-in" ? state.sync : null;
  const waiting = sync && signOutPendingText(sync);
  return (
    <View style={styles.body}>
      <Text style={[text.ui, styles.words]}>
        This phone's planner is deleted once it has reached the server. Your account keeps it: signing in again brings it back. Without an account this phone gets no reminders.
      </Text>
      {waiting && <Text style={[text.ui, styles.strong]}>{waiting}</Text>}
      {sync && sync.rejected.length > 0 && <Text style={[text.ui, styles.strong]}>{`${plural(sync.rejected.length, "change")} the server refused will be lost too.`}</Text>}
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button variant="danger" label="Sign out" disabled={asked} onPress={() => void go(false)} />
      <Button variant="ghost" label="Cancel" onPress={() => close()} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  words: { color: color.secondary, lineHeight: 20 },
  strong: { lineHeight: 20 },
});
