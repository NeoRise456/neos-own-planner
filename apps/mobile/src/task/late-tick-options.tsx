import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type Moment, type Task, momentLocal, splitDateTime, tickOptions } from "@planner/core";
import { currentClock, momentLabel } from "@planner/app";
import { color, radius, text, TOUCH } from "@/theme";
import { Label } from "@/ui/bits";
import { Button } from "@/ui/button";
import { ChevronRightIcon } from "@/ui/icons";
import { useSheetClose } from "@/ui/sheet";
import { MomentForm } from "./moment-form";
import { useTaskActions } from "./use-task-actions";

/** The choices are worked out once, when it opens (@planner/core `tickOptions`). */
export function LateTickOptions({ task }: { task: Task }) {
  const actions = useTaskActions(task);
  const close = useSheetClose();
  const [options] = useState(() => tickOptions(task, currentClock()));

  const [picking, setPicking] = useState(false);

  function done(at: Moment) {
    void actions.tick(at);
    close();
  }

  return (
    <View style={styles.content}>
      <View style={styles.head}>
        <Label>{options ? "Missed" : "Not missed any more"}</Label>
        <Text style={[text.body, { color: color.white }]}>{task.title}</Text>
      </View>
      {options && picking ? (
        <MomentForm start={options.onTime} submit="Done" onSubmit={done} onCancel={() => setPicking(false)} />
      ) : options ? (
        <View>
          <Option label="Done now" note={splitDateTime(momentLocal(options.doneNow)).time} onPress={() => done(options.doneNow)} />
          <Option label="Done on time" note={momentLabel(options.onTime)} onPress={() => done(options.onTime)} />
          <Option label="Pick a time…" note={<ChevronRightIcon color={color.label} />} onPress={() => setPicking(true)} />
        </View>
      ) : (
        // Ticked, moved or cancelled on another device in the meantime.
        <Button label="Close" onPress={() => close()} />
      )}
    </View>
  );
}

function Option({ label, note, onPress }: { label: string; note: ReactNode; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={typeof note === "string" ? `${label}, ${note}` : label} onPress={onPress} style={({ pressed }) => [styles.option, pressed && { backgroundColor: color.fill }]}>
      <Text style={text.ui}>{label}</Text>
      {typeof note === "string" ? <Text style={[text.meta, { color: color.label }]}>{note}</Text> : note}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14 },
  head: { gap: 6 },
  // Its text lines up with the title; the pressed background hangs into the margin.
  option: {
    minHeight: TOUCH + 4,
    marginHorizontal: -12,
    paddingHorizontal: 12,
    borderRadius: radius.card,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
});
