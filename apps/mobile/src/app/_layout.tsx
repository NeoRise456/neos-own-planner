import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { DataProvider, type DataContextValue } from "@planner/data/react";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { openData } from "@/data/db";
import { color } from "@/theme";

SplashScreen.preventAutoHideAsync();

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
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }} />
      </DataProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: color.bg } });
