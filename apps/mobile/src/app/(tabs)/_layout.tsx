/** The four sections, side by side under the tab bar. Everything else opens over them, from the root stack. */
import { Tabs } from "expo-router/js-tabs";
import { color } from "@/theme";
import { TabBar } from "@/ui/tab-bar";

export default function Sections() {
  return (
    // Back goes to Todo from the others, and leaves the app from Todo.
    <Tabs
      backBehavior="firstRoute"
      tabBar={({ state, navigateToTab }) => <TabBar routes={state.routes} index={state.index} go={navigateToTab} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="calendar" />
      <Tabs.Screen name="routines" />
      <Tabs.Screen name="protocols" />
    </Tabs>
  );
}
