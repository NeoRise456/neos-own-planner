/**
 * Why reminders need a permission, then Android's own question: once per account on this phone,
 * after signing in or on updating to a version that has them. Afterwards, Settings has the button.
 */
import { useCallback, useEffect, useState } from "react";
import { asksForReminders, useAccount } from "@planner/app";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { Cover } from "@/account/parts";
import { Button } from "@/ui/button";
import { showMessage } from "@/ui/snackbar";
import { askPermission, usePush } from "./push";

const KEY = "reminders-asked";
/** The account it's settled for on this phone. Undefined until it's read; if it can't be, nobody is asked. */
const useAsked = create<{ user: string | null | undefined }>(() => ({ user: undefined }));

let reading = false;
function readAsked() {
  if (reading) return;
  reading = true;
  SecureStore.getItemAsync(KEY).then(
    (user) => useAsked.setState({ user }),
    (e) => console.warn("Whether reminders were asked about couldn't be read", e),
  );
}

const writeAsked = (user: string) => SecureStore.setItemAsync(KEY, user).catch((e) => console.warn("That reminders were asked about couldn't be saved", e));

/** Whether the question goes over the app now. */
export function useAsksForReminders(): boolean {
  const account = useAccount();
  const permission = usePush((s) => s.permission);
  const asked = useAsked((s) => s.user);
  useEffect(readAsked, []);

  // Already allowed: turning it off later in Android's settings isn't a reason to ask.
  const user = account.status === "signed-in" ? account.user.id : null;
  useEffect(() => {
    if (permission !== "granted" || user === null || asked === undefined || asked === user) return;
    useAsked.setState({ user });
    void writeAsked(user);
  }, [permission, user, asked]);

  return asksForReminders(account, permission, asked);
}

export function AskReminders({ userId }: { userId: string }) {
  const [answered, setAnswered] = useState(false);
  const answer = useCallback(
    async (yes: boolean) => {
      setAnswered(true);
      // Before Android's question, in case the app closes with it open.
      await writeAsked(userId);
      const on = yes && (await askPermission().catch(() => false));
      useAsked.setState({ user: userId });
      if (!on) showMessage("Reminders are off on this phone. You can turn them on in Settings.");
    },
    [userId],
  );
  const notNow = useCallback(() => void (answered || answer(false)), [answered, answer]);

  return (
    <Cover
      title="Reminders on this phone?"
      body="A notification before a task starts and before its deadline, and a summary of the day each morning. Android asks you next."
      onBack={notNow}
      actions={
        <>
          <Button variant="primary" label="Turn on reminders" disabled={answered} onPress={() => void answer(true)} />
          <Button variant="ghost" label="Not now" disabled={answered} onPress={notNow} />
        </>
      }
    />
  );
}
