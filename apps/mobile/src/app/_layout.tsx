import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { DataProvider, type DataContextValue } from "@planner/data/react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AccountLayer } from "@/account/layer";
import { openData } from "@/data/db";
import { color } from "@/theme";
import { OverlayHost } from "@/ui/overlay";
import { Snackbar } from "@/ui/snackbar";

SplashScreen.preventAutoHideAsync();

/** Todo is always under whatever opens first (a notification opens a task directly). */
export const unstable_settings = { anchor: "index" };

/** A `<Sheet>` over the screen behind; it animates itself. */
const SHEET = { presentation: "transparentModal", animation: "none", contentStyle: { backgroundColor: "transparent" } } as const;
/** A full screen that comes up over the current one. */
const FORM = { animation: "slide_from_bottom" } as const;

/** The splash stays until the database is open, so no screen draws without data. */
export default function RootLayout() {
  const [data, setData] = useState<DataContextValue | null>(null);

  useEffect(() => {
    openData().then(setData);
  }, []);

  useEffect(() => {
    if (data) SplashScreen.hide();
  }, [data]);

  if (!data) return null;
  return (
    <GestureHandlerRootView style={styles.root}>
      <DataProvider value={data}>
        <StatusBar style="light" />
        <AccountLayer>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="go-to-day" options={SHEET} />
            <Stack.Screen name="task" options={SHEET} />
            <Stack.Screen name="late-tick" options={SHEET} />
            <Stack.Screen name="task-form" options={FORM} />
            <Stack.Screen name="move" options={FORM} />
            <Stack.Screen name="settings" />
            <Stack.Screen name="sign-in" options={FORM} />
            <Stack.Screen name="time-zone" options={FORM} />
          </Stack>
          <OverlayHost />
        </AccountLayer>
        <Snackbar />
      </DataProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: color.bg } });
