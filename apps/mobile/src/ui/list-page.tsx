/**
 * What the Routines and Protocols screens are made of (the desktop's `components/app/list-page.tsx`):
 * a section's screen with its heading, groups of cards under a label, and the screen one card opens.
 */
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { usePlanLock } from "@planner/app";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountAlert } from "@/account/alert";
import { goBack, nav } from "@/lib/nav";
import { color, radius, text } from "@/theme";
import { Label, SectionHeader } from "./bits";
import { Button, RoundButton } from "./button";
import { ChevronLeftIcon, ChevronRightIcon, DotsIcon, PlusIcon, SettingsIcon } from "./icons";
import { PlanLockNote } from "./plan-lock";
import { FormScroll } from "./scroll";

/** `summary`: how many of each ("1 active · 2 drafts"). `action` makes a new one; locked with the plan. */
export function ListScreen({ title, summary, action, onAction, children }: { title: string; summary?: string; action: string; onAction: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const locked = usePlanLock() !== null;
  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <View style={styles.bar}>
          <Label>{summary ?? ""}</Label>
          <View style={styles.right}>
            <AccountAlert />
            <RoundButton plain label="Settings" icon={SettingsIcon} onPress={nav.settings} />
          </View>
        </View>
        <View style={styles.heading}>
          <Text style={[text.title, styles.title]} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {title}
          </Text>
          <Button variant="primary" icon={PlusIcon} label={action} disabled={locked} onPress={onAction} />
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <PlanLockNote />
        {children}
      </ScrollView>
    </View>
  );
}

/** `order`: how its cards are sorted, in words. `empty`: the line shown instead of the cards. */
export function CardGroup({ label, order, empty, children }: { label: string; order?: string; empty?: string | false; children?: ReactNode }) {
  return (
    <View style={styles.group}>
      <SectionHeader label={label} right={empty ? undefined : order} />
      {empty ? <Text style={[text.meta, styles.empty]}>{empty}</Text> : <View style={styles.cards}>{children}</View>}
    </View>
  );
}

/** The whole card opens it. `quiet`: over or past, it sits back. `label`: read aloud, in one go. */
export function ListCard({ label, quiet, onPress, children }: { label: string; quiet?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.card, quiet && styles.quiet, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

/** A year of what's over, folded or open. */
export function YearFold({ year, count, open, onToggle, children }: { year: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <View style={styles.cards}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${year}, ${count}`} onPress={onToggle} style={styles.year}>
        <Text style={text.ui}>{year}</Text>
        <Text style={[text.meta, { color: color.label }]}>{String(count)}</Text>
        <View style={open && styles.turned}>
          <ChevronRightIcon color={color.label} size={11} />
        </View>
      </Pressable>
      {open && children}
    </View>
  );
}

/** The screen of one routine or protocol: back, its title, and ••• with what can be done (`onMenu`). `heading` goes above the title, `under` right below it, `actions` fixed at the bottom, above the keyboard. */
export function DetailScreen({ title, heading, under, onMenu, actions, children }: { title: string; heading?: ReactNode; under?: ReactNode; onMenu?: () => void; actions?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.screen} keyboardVerticalOffset={-insets.bottom}>
      <View style={[styles.detailTop, { paddingTop: insets.top + 8 }]}>
        <RoundButton plain label="Back" icon={ChevronLeftIcon} onPress={goBack} />
        {onMenu && <RoundButton plain label="More" icon={DotsIcon} onPress={onMenu} />}
      </View>
      <FormScroll style={styles.fill} contentContainerStyle={[styles.content, { paddingBottom: (actions ? 0 : insets.bottom) + 32 }]}>
        <View style={styles.detailHead}>
          {heading}
          <Text style={text.title} accessibilityRole="header">
            {title}
          </Text>
          {under}
        </View>
        {children}
      </FormScroll>
      {actions && <View style={[styles.actions, { paddingBottom: insets.bottom + 8 }]}>{actions}</View>}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  fill: { flex: 1 },
  top: { paddingHorizontal: 20, paddingBottom: 14, gap: 8 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  right: { flexDirection: "row", alignItems: "center", marginRight: -9 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 32, gap: 28, flexGrow: 1 },
  group: { gap: 12 },
  empty: { color: color.label, lineHeight: 18 },
  cards: { gap: 10 },
  card: { gap: 14, paddingHorizontal: 16, paddingVertical: 16, borderWidth: 1, borderColor: color.line, borderRadius: radius.tile },
  quiet: { gap: 6, paddingVertical: 13, borderColor: color.lineSoft },
  pressed: { backgroundColor: color.raised, borderColor: color.lineDash },
  year: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "flex-start" },
  turned: { transform: [{ rotate: "90deg" }] },
  detailTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingBottom: 4 },
  detailHead: { gap: 8 },
  actions: { flexDirection: "row", gap: 8, paddingHorizontal: 20, paddingTop: 8, borderTopWidth: 1, borderTopColor: color.lineFaint, backgroundColor: color.bg },
});
