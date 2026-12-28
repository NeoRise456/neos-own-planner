/** Settings → Reminders: what Android holds back on this phone, and the way to its page. Read again on coming back (`push.ts`). */
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import { limitsBackground, type PushNotice, pushNotice, useSettings } from "@planner/app";
import Constants from "expo-constants";
import { color, text } from "@/theme";
import { Button } from "@/ui/button";
import { showMessage } from "@/ui/snackbar";
import { askPermission, type Channel, usePush } from "./push";

/** This app's page in Android's settings. */
async function openAppPage() {
  await Linking.openSettings().catch(() => showMessage("Android's settings didn't open. Look for this app in them."));
}

/** This app's notifications in Android's settings, or one kind of them. A phone without that page opens the app's. */
async function openNotifications(channel?: Channel) {
  const id = Constants.expoConfig?.android?.package;
  if (!id) return openAppPage();
  const app = { key: "android.provider.extra.APP_PACKAGE", value: id };
  const opening = channel
    ? Linking.sendIntent("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [app, { key: "android.provider.extra.CHANNEL_ID", value: channel }])
    : Linking.sendIntent("android.settings.APP_NOTIFICATION_SETTINGS", [app]);
  await opening.catch(openAppPage);
}

function open(what: PushNotice["opens"]) {
  if (what === "question") void askPermission().catch(() => openNotifications());
  else void openNotifications(what === "app" ? undefined : what);
}

/** Nothing when all is well. */
export function PushNoticeRow() {
  const permission = usePush((s) => s.permission);
  const off = usePush((s) => s.off);
  const { summaryOn } = useSettings();
  const notice = pushNotice({ permission, off }, summaryOn);
  if (!notice) return null;
  return (
    <>
      <View style={styles.block}>
        <View style={styles.words} accessibilityLiveRegion="polite">
          <Text style={text.ui}>{notice.title}</Text>
          <Text style={[text.meta, styles.note]}>{notice.text}</Text>
        </View>
        <Button variant="primary" label={notice.button} onPress={() => open(notice.opens)} />
      </View>
      <View style={styles.line} />
    </>
  );
}

const LIMITED = Platform.OS === "android" && limitsBackground(Platform.constants.Manufacturer);

/** Only on phones that limit apps in the background, with notifications on. The app can't tell whether it's limited, so it's always there. */
export function BatteryHelp() {
  const granted = usePush((s) => s.permission === "granted");
  if (!LIMITED || !granted) return null;
  return (
    <>
      <View style={styles.line} />
      <View style={styles.block}>
        <View style={styles.words}>
          <Text style={text.ui}>Late or missing?</Text>
          <Text style={[text.meta, styles.note]}>
            This phone can stop apps you aren't using. On this app's page, open Battery usage and let it run in the background. After a “Force stop”, nothing arrives until you open the app.
          </Text>
        </View>
        <Button label="Open this app's page" onPress={() => void openAppPage()} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  block: { gap: 12 },
  words: { gap: 4 },
  note: { color: color.label },
  line: { height: 1, backgroundColor: color.lineSoft },
});
