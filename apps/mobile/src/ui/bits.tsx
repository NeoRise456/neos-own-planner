/** Small pieces every screen uses (the desktop's `components/ui/bits.tsx`). */
import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { type Tone, toneHex } from "@planner/app";
import { color, font, radius, text } from "@/theme";

/** "SCHEDULED", "TAGS" */
export function Label({ children, bright }: { children: string; bright?: boolean }) {
  return <Text style={[text.label, bright && { color: color.secondary }]}>{children}</Text>;
}

/** A section's label with a hairline under it, and something on the right (a note, a button). */
export function SectionHeader({ label, right, bright }: { label: string; right?: ReactNode; bright?: boolean }) {
  return (
    <View style={styles.header} accessibilityRole="header">
      <Label bright={bright}>{label}</Label>
      {typeof right === "string" ? <Text style={[text.meta, { color: color.label }]}>{right}</Text> : right}
    </View>
  );
}

/** 0–100. `dim`: of something that's over. */
export function Progress({ value, label, dim }: { value: number; label: string; dim?: boolean }) {
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }}>
      <View style={[styles.bar, { width: `${value}%` }, dim && { backgroundColor: color.placeholder }]} />
    </View>
  );
}

/** In front of a header's title: filled = done or running, outline = not yet, grey = missed or over. */
export function ToneMark({ tone, filled, dim, size = 14 }: { tone: Tone; filled?: boolean; dim?: boolean; size?: number }) {
  const hex = dim ? color.lineDash : toneHex(tone);
  return <View style={{ width: size, height: size, borderRadius: radius.step, borderWidth: filled ? 0 : 2, borderColor: hex, backgroundColor: filled ? hex : undefined }} />;
}

/** One per copy of a count task ("Water 2/4"). */
export function MiniSquare({ tone, filled }: { tone: Tone; filled: boolean }) {
  const hex = toneHex(tone);
  return <View style={[styles.mini, { borderColor: hex, backgroundColor: filled ? hex : undefined }]} />;
}

/** A dim glyph tile, a heading, one line of help and its actions. Never a dashed box. */
export function EmptyState({ glyph, title, body, children }: { glyph: string; title: string; body?: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <View style={styles.tile}>
        <Text style={{ fontFamily: font.glyph, fontSize: 30, color: color.lineDash }}>{glyph}</Text>
      </View>
      <Text style={[text.body, { color: color.white }]}>{title}</Text>
      {!!body && <Text style={[text.meta, styles.help]}>{body}</Text>}
      {children}
    </View>
  );
}

export function Loader({ label }: { label: string }) {
  return <ActivityIndicator color={color.label} accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 32,
    borderBottomWidth: 1,
    borderBottomColor: color.lineSoft,
  },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: color.fill, overflow: "hidden" },
  bar: { height: 4, borderRadius: 2, backgroundColor: color.white },
  mini: { width: 8, height: 8, borderRadius: 2, borderWidth: 1 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 32 },
  tile: { width: 64, height: 64, borderRadius: radius.tile, borderWidth: 1, borderColor: color.line, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  help: { color: color.label, textAlign: "center", maxWidth: 300 },
});
