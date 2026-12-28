import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { DataProvider, type DataContextValue } from "@planner/data/react";
import { Stack, useIsFocused } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AccountLayer } from "@/account/layer";
import { openData } from "@/data/db";
import { NotificationsLayer } from "@/notifications";
import { startPush } from "@/notifications/push";
import { ContinueDraft } from "@/task/continue-draft";
import { color } from "@/theme";
import { OnTop, OverlayHost } from "@/ui/overlay";
import { Snackbar } from "@/ui/snackbar";

SplashScreen.preventAutoHideAsync();

/** The sections, on Todo, are always under whatever opens first (a notification opens a task directly). */
export const unstable_settings = { anchor: "(tabs)" };

/** A `<Sheet>` over the screen behind; it animates itself. */
const SHEET = { presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } } as const;
/** A full screen that comes up over the current one. */
const FORM = { animation: "slide_from_bottom" } as const;

/** A screen reader doesn't read what a sheet or a form covers. */
function Covered({ children }: { children: ReactNode }) {
  const onTop = useIsFocused();
  return (
    <View style={styles.screen} importantForAccessibility={onTop ? "auto" : "no-hide-descendants"}>
      <OnTop value={onTop}>{children}</OnTop>
    </View>
  );
}

/** The splash stays until the database is open, so no screen draws without data. */
export default function RootLayout() {
  const [data, setData] = useState<DataContextValue | null>(null);

  useEffect(() => {
    openData().then(setData);
  }, []);

  useEffect(() => startPush(), []);

  useEffect(() => {
    if (data) SplashScreen.hide();
  }, [data]);

  if (!data) return null;
  return (
    <GestureHandlerRootView style={styles.root}>
      <DataProvider value={data}>
        <StatusBar style="light" />
        <AccountLayer>
          <Stack screenLayout={({ children }) => <Covered>{children}</Covered>} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="go-to-day" options={SHEET} />
            <Stack.Screen name="task" options={SHEET} />
            <Stack.Screen name="late-tick" options={SHEET} />
            <Stack.Screen name="task-form" options={FORM} />
            <Stack.Screen name="move" options={FORM} />
            <Stack.Screen name="routine" />
            <Stack.Screen name="routine-form" options={FORM} />
            <Stack.Screen name="routine-dates" options={FORM} />
            <Stack.Screen name="entry-form" options={FORM} />
            <Stack.Screen name="protocol" />
            <Stack.Screen name="protocol-form" options={FORM} />
            <Stack.Screen name="settings" />
            <Stack.Screen name="tags" />
            <Stack.Screen name="sign-in" options={FORM} />
            <Stack.Screen name="time-zone" options={FORM} />
          </Stack>
          <ContinueDraft />
          <NotificationsLayer />
          <OverlayHost />
        </AccountLayer>
        <Snackbar />
      </DataProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 }, root: { flex: 1, backgroundColor: color.bg } });
