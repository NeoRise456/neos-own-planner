/** New protocol: only its title. The steps are written on its own screen, which opens after. */
import { useState } from "react";
import { StyleSheet, Text } from "react-native";
import { usePlanLock } from "@planner/app";
import { useRepos } from "@planner/data/react";
import { act } from "@/lib/act";
import { nav } from "@/lib/nav";
import { color, text } from "@/theme";
import { Button } from "@/ui/button";
import { Input } from "@/ui/field";
import { FormScreen } from "@/ui/form-screen";
import { useLeaveForm } from "@/ui/leave-form";
import { PlanLockNote } from "@/ui/plan-lock";

export default function ProtocolForm() {
  const repos = useRepos();
  const locked = usePlanLock() !== null;
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string>();
  /** Stays on once it's made: a tap while the screen leaves doesn't make another. */
  const [saving, setSaving] = useState(false);
  const { close, asking } = useLeaveForm(!!title.trim() && !saving, "Leave without making this protocol?");

  /** Enter brings its own text: what was just typed may not be drawn yet. */
  async function create(typed = title) {
    if (locked || saving) return;
    if (!typed.trim()) return setError("The title can't be empty.");
    setSaving(true);
    const made = await act(repos.protocols.create(typed));
    if (made) nav.madeProtocol(made.id);
    else setSaving(false);
  }

  return (
    <FormScreen title="New protocol" onClose={close} actions={<Button grow variant="primary" label="Create protocol" disabled={locked || saving} onPress={() => void create()} />}>
      <Text style={[text.meta, styles.what]}>A list of steps to remember. Add the steps on the next screen.</Text>
      <Input
        title
        autoFocus
        label="Title"
        placeholder="Shower"
        error={error}
        value={title}
        onChangeText={(next) => {
          setTitle(next);
          setError(undefined);
        }}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={(e) => void create(e.nativeEvent.text)}
      />
      <PlanLockNote />
      {asking}
    </FormScreen>
  );
}

const styles = StyleSheet.create({ what: { color: color.label, lineHeight: 18 } });
