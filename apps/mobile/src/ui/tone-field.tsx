/** The color of a routine or a tag (the desktop's `TonePicker`): the presets, or one of your own. */
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { isCustomTone, luminance, type Tone, TONE_NAMES, toneHex } from "@planner/app";
import { color, radius } from "@/theme";
import { ColorPicker } from "./color-picker";
import { Field, type FieldProps } from "./field";
import { PlusIcon } from "./icons";
import { Picker } from "./sheet";

export function ToneField({ value, onChange, ...field }: FieldProps & { value: Tone; onChange: (tone: Tone) => void }) {
  const custom = isCustomTone(value);
  /** The last one of your own: a preset and back keeps it. */
  const [mine, setMine] = useState<Tone | null>(custom ? value : null);
  const [picking, setPicking] = useState(false);
  const dark = custom && luminance(value) < 0.3;
  const help = !custom ? field.help : dark ? `${value.toUpperCase()} is quite dark. What's done puts dark text on it, so it may be hard to read.` : `Custom ${value.toUpperCase()}`;
  return (
    <Field {...field} help={help}>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={field.label}>
        {TONE_NAMES.map((tone) => (
          <Swatch key={tone} label={tone} hex={toneHex(tone)} on={tone === value} onPress={() => onChange(tone)} />
        ))}
        {mine && <Swatch label={`Custom ${mine}`} hex={toneHex(mine)} on={value === mine} onPress={() => (value === mine ? setPicking(true) : onChange(mine))} />}
        <Pressable accessibilityRole="button" accessibilityLabel={mine ? "Change the custom color" : "Custom color"} onPress={() => setPicking(true)} style={({ pressed }) => [styles.box, pressed && { backgroundColor: color.fill }]}>
          <View style={styles.own}>
            <PlusIcon size={12} color={color.label} />
          </View>
        </Pressable>
      </View>
      {picking && (
        <Picker label="Custom color" onClosed={() => setPicking(false)}>
          <ColorPicker
            value={mine ? toneHex(mine) : toneHex(value)}
            onPick={(hex) => {
              setMine(hex as Tone);
              onChange(hex as Tone);
            }}
          />
        </Picker>
      )}
    </Field>
  );
}

function Swatch({ label, hex, on, onPress }: { label: string; hex: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress} style={[styles.box, on && { borderColor: color.white }]}>
      <View style={[styles.swatch, { backgroundColor: hex }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Six in a row on the narrowest phone, each a whole touch target.
  swatches: { flexDirection: "row", flexWrap: "wrap", margin: -4 },
  box: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent", borderRadius: radius.card },
  swatch: { width: 28, height: 28, borderRadius: radius.btn },
  own: { width: 28, height: 28, borderRadius: radius.btn, borderWidth: 1, borderColor: color.lineDash, alignItems: "center", justifyContent: "center" },
});
