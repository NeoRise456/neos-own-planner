/**
 * Draws its children above every screen and sheet, in the root layout's `<OverlayHost>`. For
 * what opens from a field and isn't a place to go (a picker): the field may sit in a form or in
 * a sheet, and it opens the same in both. Not Android's Modal: that's another window, with its
 * own keyboard and gestures. Only the root layout's contexts reach it (data, safe area).
 */
import { type ReactNode, useLayoutEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { create } from "zustand";

interface Layer {
  id: number;
  node: ReactNode;
}

const useLayers = create<{ layers: Layer[] }>(() => ({ layers: [] }));
let seq = 0;

export function Overlay({ children }: { children: ReactNode }) {
  const [id] = useState(() => ++seq);
  // Every render: what's inside follows the component that draws it.
  useLayoutEffect(() => {
    useLayers.setState(({ layers }) => ({
      layers: layers.some((l) => l.id === id) ? layers.map((l) => (l.id === id ? { id, node: children } : l)) : [...layers, { id, node: children }],
    }));
  });
  useLayoutEffect(() => () => useLayers.setState(({ layers }) => ({ layers: layers.filter((l) => l.id !== id) })), [id]);
  return null;
}

/** Once, in the root layout, after the screens and before the messages. */
export function OverlayHost() {
  return useLayers((s) => s.layers).map(({ id, node }) => (
    <View key={id} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {node}
    </View>
  ));
}
