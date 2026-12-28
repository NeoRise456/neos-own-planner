import type { ExpoConfig } from "expo/config";
import { version } from "./package.json";

const { firebaseFile } = require("./plugins/firebase-file");

/**
 * Two apps that never mix (docs/MOBILE.md): "NeoPlanner Dev" while developing, and
 * "NeoPlanner" when APP_VARIANT=production. Separate id, data and session.
 */
const production = process.env.APP_VARIANT === "production";
/** The logo; for the development app, black on white, so nobody writes real tasks in the wrong one. */
const icon = (name: string) => `./assets/icon/${name}${production ? "" : "-dev"}.png`;

const config: ExpoConfig = {
  name: production ? "NeoPlanner" : "NeoPlanner Dev",
  slug: "neoplanner",
  scheme: production ? "neoplanner" : "neoplanner-dev",
  version,
  platforms: ["android"],
  orientation: "portrait",
  userInterfaceStyle: "dark",
  backgroundColor: "#000000",
  icon: icon("icon"),
  android: {
    // Android refuses to install an older one over it: 1.2.3 is 10203.
    versionCode: version.split(".").reduce((code, part) => code * 100 + Number(part), 0),
    package: production ? "com.neo.planner" : "com.neo.planner.dev",
    googleServicesFile: firebaseFile(production),
    // A restored copy would bring back an old database (EDGE-CASES.md C7–C9).
    allowBackup: false,
    // What libraries and the development tools ask for and the real app never uses. "Nearby devices"
    // (ACCESS_LOCAL_NETWORK) is how a development build reaches Metro from Android 17 on.
    blockedPermissions: production
      ? [
          "android.permission.ACCESS_LOCAL_NETWORK",
          "android.permission.SYSTEM_ALERT_WINDOW",
          "android.permission.READ_EXTERNAL_STORAGE",
          "android.permission.WRITE_EXTERNAL_STORAGE",
          "android.permission.USE_BIOMETRIC",
          "android.permission.USE_FINGERPRINT",
        ]
      : [],
    adaptiveIcon: {
      backgroundColor: production ? "#000000" : "#FFFFFF",
      foregroundImage: icon("foreground"),
      monochromeImage: icon("foreground"),
    },
  },
  plugins: [
    ...(production ? ["./plugins/release-signing"] : []),
    "expo-router",
    "expo-secure-store",
    ["expo-notifications", { icon: "./assets/icon/notification.png", defaultChannel: "reminders" }],
    ["expo-splash-screen", { backgroundColor: "#000000", image: "./assets/icon/foreground.png", imageWidth: 200 }],
    [
      "expo-font",
      {
        // On Android the family is the file's name.
        fonts: [
          "./assets/fonts/DepartureMono-Regular.otf",
          "node_modules/@expo-google-fonts/figtree/400Regular/Figtree_400Regular.ttf",
          "node_modules/@expo-google-fonts/figtree/500Medium/Figtree_500Medium.ttf",
          "node_modules/@expo-google-fonts/figtree/600SemiBold/Figtree_600SemiBold.ttf",
          "node_modules/@expo-google-fonts/figtree/800ExtraBold/Figtree_800ExtraBold.ttf",
          "node_modules/@expo-google-fonts/doto/900Black/Doto_900Black.ttf",
        ],
      },
    ],
    [
      "expo-build-properties",
      {
        // Windows: this CMake brings a Ninja that takes long paths.
        android: process.platform === "win32" ? { cmakeVersion: "3.31.6" } : {},
      },
    ],
  ],
  experiments: { typedRoutes: true },
};

export default config;
