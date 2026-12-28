import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { type LocalTime, parseTimeInput, splitDateTime } from "@planner/core";
import { useClock } from "@planner/app";
import { color, radius, text } from "@/theme";
import { Button } from "./button";
import { type FieldProps, Input, PickField } from "./field";
import { ClockIcon } from "./icons";
import { Picker, useSheetClose } from "./sheet";
import { Wheel, WHEEL_HEIGHT, WHEEL_ROW, type WheelHandle } from "./wheel";

/** A time, 24-hour, turned on two wheels or typed (DESIGN.md "Date & time fields"). "" = none. `required`: it can't be cleared. */
export function TimeField({
  value,
  onChange,
  required,
  placeholder = "No time",
  ...field
}: FieldProps & { value: LocalTime | ""; onChange: (value: LocalTime | "") => void; required?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickField {...field} icon={ClockIcon} value={value} placeholder={placeholder} onPress={() => setOpen(true)} onClear={required ? undefined : () => onChange("")} />
      {open && (
        <Picker label={field.label} onClosed={() => setOpen(false)}>
          <TimeWheels value={value} onSet={onChange} />
        </Picker>
      )}
    </>
  );
}

/**
 * The time changes only with Set: leaving any other way keeps the one there was. An empty field
 * starts from now. The box and the wheels follow each other.
 */
function TimeWheels({ value, onSet }: { value: LocalTime | ""; onSet: (value: LocalTime) => void }) {
  const close = useSheetClose();
  const now = splitDateTime(useClock().at).time;
  const [time, setTime] = useState<LocalTime>(value || now);
  /** What the box says while it's being typed (null = the time). */
  const [typed, setTyped] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  /** Set was pressed: it's done once the wheels stop, with the number they stop on. */
  const [setting, setSetting] = useState(false);
  const [turning, setTurning] = useState({ hours: false, minutes: false });
  const hours = useRef<WheelHandle>(null);
  const minutes = useRef<WheelHandle>(null);

  function show(next: LocalTime) {
    setTime(next);
    // They roll to a time that's already known.
    setTurning({ hours: false, minutes: false });
    hours.current?.roll(hourOf(next));
    minutes.current?.roll(minuteOf(next));
  }

  function type(words: string) {
    setTyped(words);
    setBad(false);
    const read = parseTimeInput(words);
    if (read) show(read);
  }

  function turn(change: (now: LocalTime) => LocalTime) {
    setTime(change);
    setTyped(null);
    setBad(false);
  }

  function set() {
    if (typed !== null && !parseTimeInput(typed)) return setBad(true);
    setSetting(true);
  }
  const ready = setting && !turning.hours && !turning.minutes;
  useEffect(() => {
    if (!ready) return;
    onSet(time);
    close();
    // Once: closing takes a moment, and the time is set already.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return (
    <View style={styles.picker}>
      <View style={styles.wheels}>
        <View style={styles.band} />
        <Wheel ref={hours} count={24} value={hourOf(time)} label="Hour" onTurn={(h) => turn((t) => pad(h) + t.slice(2))} onMoving={(hours) => setTurning((t) => ({ ...t, hours }))} />
        <Text style={[text.ui, styles.colon]} allowFontScaling={false}>
          :
        </Text>
        <Wheel ref={minutes} count={60} value={minuteOf(time)} label="Minute" onTurn={(m) => turn((t) => t.slice(0, 3) + pad(m))} onMoving={(minutes) => setTurning((t) => ({ ...t, minutes }))} />
      </View>
      <Input
        label="Or type it"
        error={bad ? "Type a time like 18:30, 1830 or 9." : undefined}
        value={typed ?? time}
        onChangeText={type}
        onSubmitEditing={set}
        submitBehavior="submit"
        keyboardType="number-pad"
        returnKeyType="done"
        maxLength={7}
        selectTextOnFocus
      />
      <View style={styles.foot}>
        <Button
          label="Now"
          variant="ghost"
          onPress={() => {
            setTyped(null);
            setBad(false);
            show(now);
          }}
        />
        <Button label={`Set ${time}`} variant="primary" onPress={set} />
      </View>
    </View>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const hourOf = (t: LocalTime) => Number(t.slice(0, 2));
const minuteOf = (t: LocalTime) => Number(t.slice(3));

const styles = StyleSheet.create({
  picker: { gap: 16 },
  wheels: { flexDirection: "row", alignItems: "center", height: WHEEL_HEIGHT },
  band: { position: "absolute", left: 0, right: 0, top: (WHEEL_HEIGHT - WHEEL_ROW) / 2, height: WHEEL_ROW, borderRadius: radius.btn, backgroundColor: color.fill },
  colon: { width: 20, textAlign: "center", fontSize: 22, lineHeight: WHEEL_ROW, color: color.white },
  foot: { flexDirection: "row", justifyContent: "space-between", paddingTop: 12, borderTopWidth: 1, borderTopColor: color.lineSoft },
});
