/** A timed task on the hours (DESIGN.md "Calendar block"): a block as tall as it lasts, or a marker when it has no end. */
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { type Clock, type LocalDate, nestIndent } from "@planner/core";
import { blockLook, blockTime, hm, markerLook, type Palette, type PlacedBlock, toneHex, toneOf, visualState } from "@planner/app";
import { color, font, radius, text, TOUCH } from "@/theme";
import { CheckIcon } from "@/ui/icons";
import { openTask } from "./line";

/** Dp per hour. */
export const HOUR = 56;
export const topOf = (minutes: number) => (minutes / 60) * HOUR;

const TITLE_LINE = 17;
const TIME_LINE = 14;
const PAD = 5;
const GAP = 2;

/** `width`: the column's. */
export function Block({ block, width, day, clock, palette }: { block: PlacedBlock; width: number; day: LocalDate; clock: Clock; palette: Palette }) {
  const { fontScale } = useWindowDimensions();
  const { task, start, drawnEnd, hasDuration, depth, col, cols } = block;
  const tone = toneOf(task, palette);
  const state = visualState(task, clock);
  const label = `${task.title}, ${blockTime(block, state)}`;
  const indent = nestIndent(depth) * width;
  const each = (width - indent - 4) / cols;
  const height = Math.max(topOf(drawnEnd - start) - 2, 14);
  const place = {
    left: indent + col * each,
    width: each - (cols > 1 ? 2 : 0),
    // Deeper blocks are always in front; cancelled ones behind everything.
    zIndex: state === "cancelled" ? 1 : 2 + depth,
  };
  const slop = Math.max(0, (TOUCH - (hasDuration ? height : 24)) / 2);
  const touch = { accessibilityRole: "button", accessibilityLabel: label, hitSlop: { top: slop, bottom: slop }, onPress: () => openTask(task, day) } as const;

  if (!hasDuration) {
    const look = markerLook(state, tone);
    return (
      <Pressable {...touch} style={[styles.marker, place, { top: topOf(start) - 1 }]}>
        {({ pressed }) => (
          <>
            <View style={[styles.line, { backgroundColor: look.line }]} />
            <View style={[styles.flag, pressed && { backgroundColor: color.fillPressed }]}>
              <Text style={[styles.time, { color: color.label }]}>{hm(start)}</Text>
              <Text numberOfLines={1} style={[styles.title, styles.shrink, { color: look.title }, state === "cancelled" && styles.struck]}>
                {task.title}
              </Text>
              {state === "done" && <CheckIcon size={10} color={toneHex(tone)} />}
            </View>
          </>
        )}
      </Pressable>
    );
  }

  const look = blockLook(state, tone);
  // What's left for the title, with the time under it when both fit.
  const room = (height - 2 * PAD) / fontScale;
  const tall = room >= TITLE_LINE + GAP + TIME_LINE;
  const lines = Math.max(1, Math.floor((room - (tall ? GAP + TIME_LINE : 0)) / TITLE_LINE));
  return (
    <Pressable
      {...touch}
      style={({ pressed }) => [
        styles.block,
        place,
        {
          top: topOf(start) + 1,
          height,
          backgroundColor: depth > 0 && state === "cancelled" ? color.bg : look.background,
          borderColor: look.border,
          borderStyle: look.dashed ? "dashed" : "solid",
        },
        !tall && styles.short,
        // One inside another gets a black outline, so the two read as separate.
        depth > 0 && styles.outlined,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.head}>
        <Text numberOfLines={lines} style={[styles.title, styles.fill, { color: look.title }, state === "cancelled" && styles.struck]}>
          {task.title}
        </Text>
        <View style={[styles.circle, state === "done" ? styles.disc : { borderColor: look.ring }]}>{state === "done" && <CheckIcon size={9} color={look.tick} />}</View>
      </View>
      {tall && (
        <Text numberOfLines={1} style={[styles.time, styles.upper, { color: look.time }]}>
          {blockTime(block, state)}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { position: "absolute", borderWidth: 1, borderRadius: radius.card, paddingHorizontal: 8, paddingVertical: PAD - 1, gap: GAP, overflow: "hidden" },
  short: { justifyContent: "center", paddingVertical: 0 },
  outlined: { boxShadow: "0 0 0 1px #000000" },
  pressed: { opacity: 0.8 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  title: { fontFamily: font.readStrong, fontSize: 13, lineHeight: TITLE_LINE, includeFontPadding: false },
  time: { ...text.label, letterSpacing: 0, textTransform: "none" },
  upper: { textTransform: "uppercase" },
  struck: { textDecorationLine: "line-through" },
  circle: { width: 13, height: 13, marginTop: 2, borderRadius: 7, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  disc: { backgroundColor: color.onTone, borderWidth: 0 },
  marker: { position: "absolute", alignItems: "flex-start" },
  line: { height: 2, borderRadius: 1, alignSelf: "stretch" },
  flag: {
    maxWidth: "100%",
    minHeight: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 6,
    backgroundColor: color.well,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
  },
});
