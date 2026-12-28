/**
 * What a task's panel shows: mark · title · when · its reminders · actions · when it was done ·
 * its routine · tags · notes · its protocol's steps (a reminder, nothing to tick).
 */
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type LocalDate, type Moment, type Tag, type Task, countProgress, inMissedList, momentLocal } from "@planner/core";
import {
  type Palette,
  countKeyOf,
  hasAccount,
  momentLabel,
  panelLine,
  reminderLines,
  toneHex,
  toneOf,
  toTagRefs,
  useAccount,
  useClock,
  usePalette,
  useProtocolMap,
  useRoutineTasks,
  useSettings,
  visualState,
} from "@planner/app";
import { useRepos } from "@planner/data/react";
import { useKeepAwake } from "expo-keep-awake";
import { act } from "@/lib/act";
import { nav } from "@/lib/nav";
import { color, font, radius, text, TOUCH } from "@/theme";
import { MiniSquare, SectionHeader, ToneMark } from "@/ui/bits";
import { Button } from "@/ui/button";
import { CheckIcon, ChevronRightIcon } from "@/ui/icons";
import { LinkedText } from "@/ui/linked-text";
import { MomentForm } from "./moment-form";
import { TagBox } from "./tag-box";
import { useTaskActions } from "./use-task-actions";

export function TaskPanel({ task, day }: { task: Task; day: LocalDate }) {
  const palette = usePalette();
  const repos = useRepos();
  const clock = useClock();
  const settings = useSettings();
  const actions = useTaskActions(task);
  const protocol = useProtocolMap().get(task.protocolId ?? "");
  const routine = task.routineEntryId !== undefined ? palette.routineOf.get(task.routineEntryId) : undefined;
  const state = visualState(task, clock);
  const tone = toneOf(task, palette);
  const reminders = hasAccount(useAccount()) ? reminderLines(task, settings, clock) : [];
  const known = useMemo(() => [...palette.tags.values()], [palette.tags]);
  const tags = task.tags.map((id) => palette.tags.get(id)).filter((t): t is Tag => t !== undefined);

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <View style={styles.mark}>
          <ToneMark tone={tone} filled={state === "done"} dim={state === "missed" || state === "cancelled"} />
        </View>
        <View style={styles.titles}>
          <Title struck={state === "cancelled"}>{task.title}</Title>
          <Text style={[text.meta, styles.grey]}>{panelLine(task, clock)}</Text>
          {reminders.map((line) => (
            <Text key={line} style={[text.meta, styles.grey]}>
              {line}
            </Text>
          ))}
          <Copies task={task} day={day} palette={palette} />
        </View>
      </View>

      <View style={styles.actions}>
        {state === "done" ? (
          <Button label="Undo" onPress={() => void actions.untick()} />
        ) : state === "missed" ? (
          <Button label="Done…" variant="primary" icon={CheckIcon} onPress={() => nav.lateTick(task.id, day)} />
        ) : state === "cancelled" ? (
          <Button label="Uncancel" onPress={() => void actions.uncancel()} />
        ) : (
          <Button label="Done" variant="primary" icon={CheckIcon} onPress={() => void actions.tick()} />
        )}
        <View style={styles.row}>
          <Button grow label="Move" onPress={() => nav.move(task.id, day)} />
          <Button grow label="Edit" onPress={() => nav.editTask(task.id, day)} />
          {(state === "todo" || state === "missed") && <Button grow label="Cancel" variant="ghost" onPress={() => void actions.cancel()} />}
        </View>
        {inMissedList(task, clock.at) && <Button label="Let it go" variant="ghost" onPress={() => void actions.letGo()} />}
      </View>

      {state === "done" && <DoneAt key={task.doneAt} task={task} />}

      {routine && (
        <View style={styles.section}>
          <SectionHeader label="Routine" />
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Opens the routine"
            onPress={() => nav.routine(routine.id)}
            style={({ pressed }) => [styles.routine, pressed && { backgroundColor: color.fill }]}
          >
            <View style={[styles.dot, { backgroundColor: toneHex(tone) }]} />
            <View style={styles.titles}>
              <Text style={[text.body, { color: color.white }]}>{routine.title}</Text>
              {!!routine.purpose && <Text style={[styles.read, { color: color.secondary }]}>{routine.purpose}</Text>}
            </View>
            <View style={styles.go}>
              <ChevronRightIcon color={color.label} />
            </View>
          </Pressable>
        </View>
      )}

      <View style={styles.section}>
        <SectionHeader label="Tags" />
        <TagBox
          placeholder={tags.length ? "Add another tag" : "Add a tag"}
          value={tags}
          known={known}
          // Saved at once; a new name becomes a tag in the same write.
          onChange={(next) => void act(repos.tasks.edit(task, {}, toTagRefs(next)))}
        />
      </View>

      {!!task.notes && (
        <View style={styles.section}>
          <SectionHeader label="Notes" />
          <LinkedText style={styles.read}>{task.notes}</LinkedText>
        </View>
      )}

      {protocol && (
        <View style={styles.section}>
          <KeepAwake />
          <SectionHeader
            label="Protocol"
            right={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={protocol.title}
                accessibilityHint="Opens the protocol"
                hitSlop={{ top: 16, bottom: 16, left: 20, right: 20 }}
                onPress={() => nav.protocol(protocol.id)}
                style={styles.protocol}
              >
                {({ pressed }) => (
                  <>
                    <Text numberOfLines={1} style={[text.meta, styles.protocolTitle, pressed && { color: color.white }]}>
                      {protocol.title}
                    </Text>
                    <ChevronRightIcon size={10} color={color.label} />
                  </>
                )}
              </Pressable>
            }
          />
          {protocol.steps.length === 0 ? (
            <Text style={[text.meta, styles.grey]}>No steps yet.</Text>
          ) : (
            <View style={styles.steps}>
              {protocol.steps.map((step, i) => (
                <View key={`${i}-${step}`} style={[styles.step, i > 0 && styles.stepLine]}>
                  <Text style={[text.meta, styles.number]}>{String(i + 1).padStart(2, "0")}</Text>
                  <Text style={[styles.read, styles.stepText]}>{step}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

/** A pasted message as a title would push Done off the screen: four lines, and a tap shows it whole. */
function Title({ children, struck }: { children: string; struck: boolean }) {
  const [whole, setWhole] = useState(false);
  return (
    <Text accessibilityRole="header" numberOfLines={whole ? undefined : 4} onPress={() => setWhole(!whole)} style={[text.title, struck && styles.struck]}>
      {children}
    </Text>
  );
}

/** Steps are read with the hands busy (or wet): the screen stays on while they're there. */
function KeepAwake() {
  useKeepAwake();
  return null;
}

/** "Water": how many of the day's copies are done. Nothing for any other task. */
function Copies({ task, day, palette }: { task: Task; day: LocalDate; palette: Palette }) {
  const key = countKeyOf(task, palette);
  const { tasks } = useRoutineTasks(day, day);
  if (key === null) return null;
  const { done, total } = countProgress(tasks.filter((t) => countKeyOf(t, palette) === key));
  if (total === 0) return null;
  const tone = toneOf(task, palette);
  return (
    <View style={styles.copies} accessible accessibilityLabel={`${done} of ${total} done`}>
      {Array.from({ length: total }, (_, i) => (
        <MiniSquare key={i} tone={tone} filled={i < done} />
      ))}
      <Text style={[text.meta, styles.grey, styles.copiesText]}>{`${done} of ${total} done`}</Text>
    </View>
  );
}

/** When it was done (it can be changed), and when it was ticked in the app if that was another moment. */
function DoneAt({ task }: { task: Task }) {
  const { tasks } = useRepos();
  const [editing, setEditing] = useState(false);
  const doneAt = task.doneAt!;
  const ticked = task.loggedAt && momentLocal(task.loggedAt) !== momentLocal(doneAt) ? momentLabel(task.loggedAt) : null;

  async function save(at: Moment) {
    if (await act(tasks.setDoneAt(task, at), "Done time changed.")) setEditing(false);
  }

  return (
    <View style={styles.section}>
      <SectionHeader
        label="Done"
        right={
          !editing && (
            <Pressable accessibilityRole="button" accessibilityLabel="Change when it was done" hitSlop={{ top: 16, bottom: 16, left: 20, right: 20 }} onPress={() => setEditing(true)}>
              {({ pressed }) => <Text style={[text.meta, { color: pressed ? color.white : color.label }]}>Change</Text>}
            </Pressable>
          )
        }
      />
      {editing ? (
        <MomentForm start={doneAt} submit="Save" onSubmit={(at) => void save(at)} onCancel={() => setEditing(false)} />
      ) : (
        <View style={styles.facts}>
          <Fact name="Done" value={momentLabel(doneAt)} />
          {ticked && <Fact name="Ticked" value={ticked} dim />}
        </View>
      )}
    </View>
  );
}

function Fact({ name, value, dim }: { name: string; value: string; dim?: boolean }) {
  return (
    <View style={styles.fact} accessible>
      <Text style={[text.ui, styles.factName]}>{name}</Text>
      <Text style={[text.ui, dim && { color: color.secondary }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 28, paddingTop: 4 },
  head: { flexDirection: "row", gap: 14 },
  mark: { paddingTop: 9 },
  titles: { flex: 1, gap: 6 },
  struck: { color: color.label, textDecorationLine: "line-through" },
  grey: { color: color.label },
  copies: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
  copiesText: { marginLeft: 6 },
  actions: { gap: 8 },
  row: { flexDirection: "row", gap: 8 },
  section: { gap: 12 },
  // Its text stays in line with the rest; what lights up when it's touched is wider.
  routine: { minHeight: TOUCH, flexDirection: "row", gap: 10, marginHorizontal: -10, marginVertical: -8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.card },
  go: { paddingTop: 4 },
  dot: { width: 8, height: 8, borderRadius: 2, marginTop: 7 },
  read: { fontFamily: font.readRegular, fontSize: 15, lineHeight: 21, color: color.fg, includeFontPadding: false },
  protocol: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  protocolTitle: { flexShrink: 1, color: color.label },
  steps: { marginTop: -10 },
  step: { flexDirection: "row", gap: 8, paddingVertical: 10 },
  stepLine: { borderTopWidth: 1, borderTopColor: color.lineFaint },
  number: { width: 24, color: color.label, lineHeight: 21 },
  stepText: { flex: 1 },
  facts: { gap: 6 },
  fact: { flexDirection: "row" },
  factName: { width: 72, color: color.label },
});
