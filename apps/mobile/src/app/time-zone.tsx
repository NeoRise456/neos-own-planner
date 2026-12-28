/** Settings → Time zone: every UTC offset with the time it is there, and a box to find one. */
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { clockAt, momentLocal, nowMoment, type OffsetMinutes, splitDateTime } from "@planner/core";
import { dayShort, formatOffset, matchesOffset, OFFSETS, systemOffset, useClock, useStoredSettings } from "@planner/app";
import { useData } from "@planner/data/react";
import { actOk } from "@/lib/act";
import { goBack } from "@/lib/nav";
import { color, radius, text, TOUCH } from "@/theme";
import { Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { CheckIcon } from "@/ui/icons";

/** null = follows the phone's, on each device its own. */
type Choice = OffsetMinutes | null;

export default function TimeZone() {
  const { repos } = useData();
  const stored = useStoredSettings().offset ?? null;
  const [typed, setTyped] = useState("");
  useClock(); // the times move

  const system = systemOffset();
  const all: Choice[] = [null, ...(stored === null || OFFSETS.includes(stored) ? OFFSETS : [stored, ...OFFSETS])];
  const found = all.filter((o) => matchesOffset(typed, o ?? system));

  async function pick(offset: Choice) {
    if (repos && (await actOk(repos.settings.edit({ offset })))) goBack();
  }

  return (
    <FormScreen title="Time zone" onClose={goBack}>
      <Input label="Find an offset" placeholder="−05:00" value={typed} onChangeText={setTyped} autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
      <View style={styles.list}>
        {found.map((o) => (
          <Row key={String(o)} offset={o ?? system} own={o === null} chosen={o === stored} onPress={() => void pick(o)} />
        ))}
        {found.length === 0 && <Text style={[text.meta, { color: color.label }]}>{`No offset like “${typed.trim()}”`}</Text>}
      </View>
    </FormScreen>
  );
}

function Row({ offset, own, chosen, onPress }: { offset: OffsetMinutes; /** The phone's. */ own: boolean; chosen: boolean; onPress: () => void }) {
  const { date, time } = splitDateTime(momentLocal(nowMoment(clockAt(Date.now(), offset))));
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, (chosen || pressed) && { backgroundColor: color.fill }]}
    >
      <Text style={[text.ui, styles.fill]}>{own ? `This phone's (${formatOffset(offset)})` : formatOffset(offset)}</Text>
      <Text style={[text.meta, { color: color.label }]}>{`${dayShort(date)} ${time}`}</Text>
      <View style={styles.mark}>{chosen && <CheckIcon color={color.white} />}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { marginHorizontal: -8 },
  row: { minHeight: TOUCH, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, borderRadius: radius.card },
  mark: { width: 14 },
});
