/**
 * Any color (DESIGN.md "Color picker"): a saturation × brightness square, a hue bar and the hex
 * itself. Inside a `<Picker>`; nothing changes until "Use color".
 */
import { type ReactNode, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { clamp01, hexToHsv, type Hsv, hsvToHex, luminance, normalizeHex } from "@planner/app";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { color, radius, text } from "@/theme";
import { Button } from "./button";
import { Input } from "./field";
import { useSheetClose } from "./sheet";

const SQUARE = 180;
const BAR = 32;
const KNOB = 26;
const HUES = ["#f00", "#ff0", "#0f0", "#0ff", "#00f", "#f0f", "#f00"];

export function ColorPicker({ value, onPick }: { value: string; onPick: (hex: string) => void }) {
  const close = useSheetClose();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value) ?? { h: 255, s: 0.3, v: 0.94 });
  /** What the box says while it's being typed (null = the color). */
  const [typed, setTyped] = useState<string | null>(null);
  const hex = hsvToHex(hsv);
  const bad = typed !== null && !normalizeHex(typed);

  function turn(change: Partial<Hsv>) {
    setTyped(null);
    setHsv((now) => ({ ...now, ...change }));
  }
  function use() {
    if (bad) return;
    onPick((typed !== null && normalizeHex(typed)) || hex);
    close();
  }

  return (
    <View style={styles.picker}>
      <Drag label="Saturation and brightness" value={`Saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`} height={SQUARE} onMove={(x, y) => turn({ s: x, v: 1 - y })} at={{ x: hsv.s, y: 1 - hsv.v }} knob={hex}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="light" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#fff" />
              <Stop offset="1" stopColor={hsvToHex({ h: hsv.h, s: 1, v: 1 })} />
            </LinearGradient>
            <LinearGradient id="dark" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity="0" />
              <Stop offset="1" stopColor="#000" />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#light)" />
          <Rect width="100%" height="100%" fill="url(#dark)" />
        </Svg>
      </Drag>
      <Drag label="Hue" value={`${hsv.h}`} height={BAR} onMove={(x) => turn({ h: Math.round(x * 359) })} at={{ x: hsv.h / 359, y: 0.5 }} knob={hsvToHex({ h: hsv.h, s: 1, v: 1 })}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
              {HUES.map((c, i) => (
                <Stop key={i} offset={i / (HUES.length - 1)} stopColor={c} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#hue)" />
        </Svg>
      </Drag>
      <View style={styles.row}>
        <View style={[styles.sample, { backgroundColor: hex }]} />
        <View style={styles.hex}>
          <Input
            label="Hex"
            error={bad ? "Six letters or numbers, like #B9A6F0." : undefined}
            value={typed ?? hex}
            onChangeText={(words) => {
              setTyped(words);
              const next = hexToHsv(words);
              if (next) setHsv(next);
            }}
            onSubmitEditing={use}
            submitBehavior="submit"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={7}
            returnKeyType="done"
            selectTextOnFocus
          />
        </View>
      </View>
      {luminance(hex) < 0.3 && <Text style={[text.meta, { color: color.error }]}>Quite dark: what's done puts dark text on it, so it may be hard to read.</Text>}
      <Button variant="primary" label="Use color" disabled={bad} onPress={use} />
    </View>
  );
}

/** A box to touch or drag on: says where, 0 to 1 each way. */
function Drag({ label, value, height, at, knob, onMove, children }: { label: string; value: string; height: number; at: { x: number; y: number }; knob: string; onMove: (x: number, y: number) => void; children: ReactNode }) {
  const [width, setWidth] = useState(1);
  const move = (x: number, y: number) => onMove(clamp01(x / width), clamp01(y / height));
  const drag = usePanGesture({
    // From the first touch: a tap picks too, and the sheet doesn't take the drag.
    minDistance: 0,
    maxPointers: 1,
    onBegin: (e) => scheduleOnRN(move, e.x, e.y),
    onUpdate: (e) => scheduleOnRN(move, e.x, e.y),
  });
  return (
    <GestureDetector gesture={drag}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: value }} style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)}>
        <View style={styles.box}>{children}</View>
        <View pointerEvents="none" style={[styles.knob, { left: at.x * width - KNOB / 2, top: at.y * height - KNOB / 2, backgroundColor: knob }]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 16, paddingTop: 4 },
  box: { flex: 1, borderRadius: radius.card, overflow: "hidden" },
  knob: { position: "absolute", width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 3, borderColor: color.white },
  row: { flexDirection: "row", gap: 12 },
  sample: { width: 48, height: 48, borderRadius: radius.btn, marginTop: 24 },
  hex: { flex: 1 },
});
