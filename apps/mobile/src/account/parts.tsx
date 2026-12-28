/** What the account's screens and covers are made of. */
import { type ReactNode, useEffect } from "react";
import { BackHandler, Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import { usePathname } from "expo-router";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, radius, text } from "@/theme";
import { Loader, Progress } from "@/ui/bits";
import { CheckIcon } from "@/ui/icons";

/** Dot-matrix "P", 5×7 squares (the desktop's `DotLogo`). */
const LOGO = ["11110", "10001", "10001", "11110", "10000", "10000", "10000"];

function DotLogo() {
  return (
    <View style={styles.logo} importantForAccessibility="no-hide-descendants">
      {LOGO.map((line, y) => (
        <View key={y} style={styles.logoLine}>
          {[...line].map((dot, x) => (
            <View key={x} style={[styles.dot, dot === "1" && { backgroundColor: color.fg }]} />
          ))}
        </View>
      ))}
    </View>
  );
}

/**
 * A step of the account over the whole app, whatever screen is open. Android's Back is only
 * `onBack`: nothing under it hears it.
 */
export function Cover({ title, body, onBack, children, actions }: { title: string; body?: string; onBack: () => void; children?: ReactNode; actions?: ReactNode }) {
  const insets = useSafeAreaInsets();
  useEffect(() => Keyboard.dismiss(), []);

  // The last one to listen is asked first: again after every change of screen underneath.
  const pathname = usePathname();
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack, pathname]);

  return (
    <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, styles.cover, { paddingTop: insets.top, paddingBottom: insets.bottom + 20 }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <DotLogo />
        <Text style={text.title} accessibilityRole="header">
          {title}
        </Text>
        {!!body && <Text style={[text.ui, styles.body]}>{body}</Text>}
        {children}
      </ScrollView>
      {actions && <View style={styles.actions}>{actions}</View>}
    </Animated.View>
  );
}

/** Leaves the app running behind, as Back does on the first screen. */
export const leaveApp = () => BackHandler.exitApp();

/** Something that's going on. `value` 0–1, or null when it isn't known: no bar (an empty one reads as stuck). */
export function SyncLine({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  return (
    <View style={styles.sync}>
      <View style={styles.line}>
        <Mark state={value !== null && value >= 1 ? "done" : "now"} label={label} />
        <Text style={[text.ui, styles.fill]}>{label}</Text>
        <Text style={[text.meta, { color: color.label }]}>{detail}</Text>
      </View>
      {value !== null && (
        <View style={styles.line}>
          <Progress value={value * 100} label={label} />
        </View>
      )}
    </View>
  );
}

export type StepState = "done" | "now" | "next";

export function Step({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  return (
    <View style={styles.step}>
      <Mark state={state} label={label} />
      <Text style={[text.ui, styles.fill, state === "next" && { color: color.label }]}>{label}</Text>
      {!!detail && <Text style={[text.meta, { color: color.label }]}>{detail}</Text>}
    </View>
  );
}

function Mark({ state, label }: { state: StepState; label: string }) {
  return <View style={styles.mark}>{state === "done" ? <CheckIcon color={color.white} /> : state === "now" ? <Loader label={label} /> : <View style={styles.square} />}</View>;
}

/** Why something wasn't done. */
export function ErrorNote({ children }: { children: string }) {
  return (
    <View style={styles.error}>
      <Text style={[text.ui, { color: color.error }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  logo: { gap: 1, marginBottom: 20 },
  logoLine: { flexDirection: "row", gap: 1 },
  dot: { width: 4, height: 4 },
  cover: { backgroundColor: color.bg },
  content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 32, gap: 8 },
  body: { color: color.label, lineHeight: 20 },
  actions: { paddingHorizontal: 20, gap: 8 },
  sync: { gap: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  step: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, borderRadius: radius.card, backgroundColor: color.well },
  mark: { width: 20, height: 20, alignItems: "center", justifyContent: "center" },
  square: { width: 7, height: 7, borderRadius: 1, borderWidth: 1, borderColor: color.lineDash },
  error: { borderRadius: radius.btn, backgroundColor: color.well, paddingHorizontal: 14, paddingVertical: 12 },
});
