import { StyleSheet, Text, View } from "react-native";
import type { Protocol, ProtocolUsage, Routine } from "@planner/core";
import { protocolCardUses, stepNumber, stepsLabel, type Tone, toneHex } from "@planner/app";
import { nav } from "@/lib/nav";
import { color, font, text } from "@/theme";
import { ListCard } from "@/ui/list-page";

/** Its first steps (what it is) and the routines that use it, or used it. */
export function ProtocolCard({ protocol, usage, routines }: { protocol: Protocol; usage: ProtocolUsage; routines: Map<string, Routine> }) {
  const past = usage.status === "past";
  const { shown, line, more } = protocolCardUses(usage, routines);
  const count = stepsLabel(protocol.steps.length);
  return (
    <ListCard quiet={past} label={[protocol.title, count, [line, more].filter(Boolean).join(" ")].join(". ")} onPress={() => nav.protocol(protocol.id)}>
      <View style={styles.head}>
        <Text style={past ? styles.pastTitle : styles.title} numberOfLines={2}>
          {protocol.title}
        </Text>
        <Text style={[text.meta, styles.grey]}>{count}</Text>
      </View>
      {!past && protocol.steps.length > 0 && (
        <View style={styles.steps}>
          {protocol.steps.slice(0, 3).map((step, i) => (
            <View key={i} style={styles.step}>
              <Text style={[text.meta, styles.grey]}>{stepNumber(i)}</Text>
              <Text style={styles.stepText} numberOfLines={1}>
                {step}
              </Text>
            </View>
          ))}
        </View>
      )}
      <View style={styles.uses}>
        {usage.status === "active" && shown.map((r) => <View key={r.id} style={[styles.dot, { backgroundColor: toneHex((r.color ?? "stone") as Tone) }]} />)}
        <Text style={[text.meta, styles.grey, styles.names]} numberOfLines={1}>
          {line}
        </Text>
        {more && <Text style={[text.meta, styles.grey]}>{more}</Text>}
      </View>
    </ListCard>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "baseline", gap: 12 },
  title: { flex: 1, fontFamily: font.readHeavy, fontSize: 18, lineHeight: 24, color: color.white, includeFontPadding: false },
  pastTitle: { flex: 1, fontFamily: font.readStrong, fontSize: 15, lineHeight: 20, color: color.fg, includeFontPadding: false },
  grey: { color: color.label },
  steps: { gap: 4 },
  step: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepText: { flex: 1, fontFamily: font.readRegular, fontSize: 14, lineHeight: 20, color: color.secondary, includeFontPadding: false },
  uses: { flexDirection: "row", alignItems: "center", gap: 8 },
  names: { flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 2 },
});
