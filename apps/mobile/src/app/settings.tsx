/** Settings (the desktop's `routes/settings.tsx`, only what the phone has). Every control saves itself. */
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { SettingsChanges } from "@planner/core";
import { formatOffset, hasAccount, useAccount, useNow, useSettings, useStoredSettings } from "@planner/app";
import { useData } from "@planner/data/react";
import Constants from "expo-constants";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountSettings } from "@/account/settings";
import { saveOpensAt, useOpensAt } from "@/calendar/opens-at";
import { actOk } from "@/lib/act";
import { goBack, nav } from "@/lib/nav";
import { BatteryHelp, PushNoticeRow } from "@/notifications/settings";
import { LeadSetting, RemindersNeedAccount } from "@/task/reminder-field";
import { TagsSetting } from "@/tags/tags-setting";
import { color, font, radius, text } from "@/theme";
import { RoundButton } from "@/ui/button";
import { PickField } from "@/ui/field";
import { ChevronLeftIcon, ChevronRightIcon } from "@/ui/icons";
import { Select } from "@/ui/select";
import { showMessage } from "@/ui/snackbar";
import { TimeField } from "@/ui/time-field";
import { ToggleRow } from "@/ui/toggle";

export default function Settings() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <RoundButton plain label="Back" icon={ChevronLeftIcon} onPress={goBack} />
        <Text style={text.title} accessibilityRole="header">
          Settings
        </Text>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <AccountSection />
        <RemindersSection />
        <TimeZoneSection />
        <CalendarSection />
        <Section
          title="Tags"
          description="Rename a tag and every task with it follows. Give it a name another tag has and you can merge the two. Deleting a tag takes it off its tasks and routines; they stay."
        >
          <TagsSetting />
        </Section>
        <Section title="About">
          <View style={styles.between}>
            <Text style={text.ui}>{Constants.expoConfig?.name ?? "NeoPlanner"}</Text>
            <Text style={[text.ui, styles.note]}>{`v${Constants.expoConfig?.version ?? "?"}`}</Text>
          </View>
        </Section>
      </ScrollView>
    </View>
  );
}

function AccountSection() {
  const owned = hasAccount(useAccount());
  return (
    <Section
      title="Account"
      description={
        owned
          ? "Your planner syncs with the server and your other devices. Signing out deletes this phone's copy; your account keeps it."
          : "Sign in to sync your planner with your PC and get reminders."
      }
    >
      <AccountSettings />
    </Section>
  );
}

/** The defaults, the same on every device of the account: the server sends the reminders. */
function RemindersSection() {
  const { repos } = useData();
  const settings = useSettings();
  const owned = hasAccount(useAccount());
  const save = async (changes: SettingsChanges) => (repos ? actOk(repos.settings.edit(changes)) : false);
  return (
    <Section title="Reminders" description="A notification before a task starts and before its deadline. These are the defaults; a task can have its own.">
      {owned ? (
        <View style={styles.block}>
          <PushNoticeRow />
          <LeadSetting moment="start" label="Before a task starts" value={settings.beforeStart} onSave={(m) => save({ beforeStart: m })} />
          <LeadSetting moment="deadline" label="Before a deadline" value={settings.beforeDue} onSave={(m) => save({ beforeDue: m })} />
          <View style={styles.line} />
          <ToggleRow
            label="Morning summary"
            hint="One notification with the day: how many tasks, the first one, what's due."
            checked={settings.summaryOn}
            onChange={(on) => void save({ summaryOn: on })}
          />
          {settings.summaryOn && <TimeField label="Sent at" required value={settings.summaryAt} onChange={(at) => void (at && save({ summaryAt: at }))} />}
          <BatteryHelp />
        </View>
      ) : (
        <RemindersNeedAccount />
      )}
    </Section>
  );
}

function TimeZoneSection() {
  const stored = useStoredSettings().offset;
  const { offset } = useSettings();
  const now = useNow();
  return (
    <Section
      title="Time zone"
      description="Moves “now”: which day is today and when a task's time runs out. It never changes the times you gave your tasks."
    >
      <View style={styles.block}>
        <PickField
          label="UTC offset"
          value={stored === undefined ? `This phone's (${formatOffset(offset)})` : formatOffset(stored)}
          after={ChevronRightIcon}
          onPress={nav.timeZone}
        />
        {/* What the setting produces: the time it makes "now". */}
        <View style={styles.between}>
          <Text style={[text.meta, styles.note]}>Now, with this zone</Text>
          <View style={styles.now}>
            <Text style={styles.clock}>{now.label}</Text>
            <Text style={[text.meta, styles.upper]}>{now.dateLabel}</Text>
          </View>
        </View>
      </View>
    </Section>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: h, label: `${String(h).padStart(2, "0")}:00` }));

function CalendarSection() {
  const opensAt = useOpensAt();
  const save = async (hour: number) => {
    if (!(await saveOpensAt(hour))) showMessage("The hour couldn't be saved.");
  };
  return (
    <Section title="Calendar" description="A day shows its 24 hours and scrolls. This is the hour at the top when you open it, on this phone; today, once it's later than that, it opens on now.">
      <Select label="Opens at" value={opensAt} options={HOURS} onPick={(hour) => void save(hour)} />
    </Section>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={[text.ui, { color: color.white }]} accessibilityRole="header">
        {title}
      </Text>
      {!!description && <Text style={[text.meta, styles.note, styles.description]}>{description}</Text>}
      <View style={styles.panel}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12, paddingRight: 20, paddingBottom: 12 },
  content: { paddingHorizontal: 20, gap: 28, paddingTop: 8 },
  section: { gap: 6 },
  description: { lineHeight: 17 },
  panel: { marginTop: 6, padding: 16, borderRadius: radius.tile, backgroundColor: color.raised },
  block: { gap: 16 },
  line: { height: 1, backgroundColor: color.lineSoft },
  note: { color: color.label },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  now: { alignItems: "flex-end", gap: 4 },
  clock: { fontFamily: font.glyph, fontSize: 32, lineHeight: 36, color: color.white, includeFontPadding: false },
  upper: { textTransform: "uppercase" },
});
