/** Settings → Account: the state in words, and what the server refused. */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { accountLine, type AccountState, type RejectedChange, useAccount, useTimeLabel } from "@planner/app";
import { account } from "@/lib/account";
import { nav } from "@/lib/nav";
import { color, font, radius, text } from "@/theme";
import { Label, Loader } from "@/ui/bits";
import { Button } from "@/ui/button";
import { AccountIcon } from "@/ui/icons";
import { SignOut } from "./sign-out";

export function AccountSettings() {
  const state = useAccount();

  if (state.status === "loading") return <Loader label="Loading the account" />;
  if (state.status === "guest" || state.status === "signing-in") {
    return (
      <View style={styles.block}>
        <View style={styles.words}>
          <Text style={text.ui}>No account on this phone</Text>
          <Text style={[text.meta, styles.note]}>Your planner lives only here: no reminders and no backup. If you uninstall the app or lose the phone, it's gone.</Text>
        </View>
        <Button variant="primary" label="Sign in" onPress={nav.signIn} />
      </View>
    );
  }

  return <WithAccount state={state} />;
}

/** Gone together with the account, so the question it had open doesn't come back with the next one. */
function WithAccount({ state }: { state: Exclude<AccountState, { status: "loading" | "guest" | "signing-in" }> }) {
  const time = useTimeLabel();
  const [leaving, setLeaving] = useState(false);
  const rejected = state.status === "signed-in" ? state.sync.rejected : [];
  return (
    <View style={styles.block}>
      <View style={styles.who}>
        <View style={styles.icon}>
          <AccountIcon color={color.secondary} />
        </View>
        <View style={styles.words}>
          <Text style={styles.name} numberOfLines={1}>
            {state.user.username}
          </Text>
          <Text style={[text.meta, styles.note]}>{accountLine(state, time, "phone")}</Text>
        </View>
      </View>
      {state.status === "signed-in" && <Button label="Sign out…" onPress={() => setLeaving(true)} />}
      {state.status === "expired" && <Button variant="primary" label="Sign in again" onPress={nav.signIn} />}
      {rejected.length > 0 && <Refused changes={rejected} time={time} />}
      {leaving && <SignOut onClosed={() => setLeaving(false)} />}
    </View>
  );
}

function Refused({ changes, time }: { changes: RejectedChange[]; time: (iso: string) => string }) {
  return (
    <View style={styles.refused}>
      <Label>Refused by the server</Label>
      <Text style={[text.meta, styles.note]}>
        These changes couldn't be saved on the server, so they were set aside to let the rest upload. They are not in your account.
      </Text>
      {changes.map((c) => (
        <View key={c.id} style={styles.change}>
          <View style={styles.words}>
            <Text style={text.body}>{c.what}</Text>
            <Text style={[text.meta, styles.note]}>{c.reason}</Text>
            <Text style={[text.meta, styles.note]}>{time(c.at)}</Text>
          </View>
          <Button variant="ghost" label="Dismiss" accessibilityLabel={`Dismiss ${c.what}`} onPress={() => account.dismissRejected(c.id)} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 16 },
  words: { flex: 1, gap: 4 },
  note: { color: color.label },
  who: { flexDirection: "row", alignItems: "center", gap: 14 },
  icon: { width: 44, height: 44, borderRadius: radius.card, backgroundColor: color.fill, alignItems: "center", justifyContent: "center" },
  name: { fontFamily: font.readHeavy, fontSize: 18, lineHeight: 22, color: color.white, includeFontPadding: false },
  refused: { gap: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: color.lineSoft },
  change: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: color.lineFaint },
});
