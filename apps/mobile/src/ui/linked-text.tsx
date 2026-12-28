import { useMemo } from "react";
import { Linking, type StyleProp, StyleSheet, Text, type TextStyle } from "react-native";
import { linkParts } from "@planner/app";
import { color } from "@/theme";
import { showMessage } from "./snackbar";

/** Text someone wrote: it can be selected, and its links, emails and phone numbers tapped. */
export function LinkedText({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  const parts = useMemo(() => linkParts(children), [children]);
  return (
    <Text selectable style={style}>
      {parts.map(({ text, href }, i) =>
        href ? (
          <Text key={i} accessibilityRole="link" style={styles.link} onPress={() => void open(href)}>
            {text}
          </Text>
        ) : (
          text
        ),
      )}
    </Text>
  );
}

async function open(href: string) {
  try {
    await Linking.openURL(href);
  } catch {
    showMessage("No app on this phone can open that.");
  }
}

const styles = StyleSheet.create({ link: { color: color.white, textDecorationLine: "underline" } });
