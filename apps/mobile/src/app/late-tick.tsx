import { Text } from "react-native";
import { text } from "@/theme";
import { Sheet } from "@/ui/sheet";

/** Placeholder: Done now / Done on time / Pick a time (docs/MOBILE.md 8.3). */
export default function LateTick() {
  return (
    <Sheet label="Not built yet">
      <Text style={text.ui}>Not built yet.</Text>
    </Sheet>
  );
}
