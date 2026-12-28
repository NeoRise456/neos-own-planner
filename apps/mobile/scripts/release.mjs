/**
 * Builds the real app, signed, and installs it over the one on the phone; its data stays.
 *
 *   pnpm --filter mobile release            build and install by USB
 *   pnpm --filter mobile release --no-install
 *
 * It rebuilds `android/` for the real app: to go back to "NeoPlanner Dev", `expo prebuild --clean` again.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP = "com.neo.planner";
const root = resolve(fileURLToPath(import.meta.url), "../..");
const android = join(root, "android");
const windows = process.platform === "win32";

const jdks = join(homedir(), ".jdks");
const jdk17 = existsSync(jdks) && readdirSync(jdks).find((name) => name.startsWith("jdk-17"));
const sdk = process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? homedir(), "Android/Sdk");
const env = { ...process.env, APP_VARIANT: "production", NODE_ENV: "production", ANDROID_HOME: sdk, ...(jdk17 && { JAVA_HOME: join(jdks, jdk17) }) };

function run(command, args, cwd = root) {
  const { status } = spawnSync(command, args, { cwd, env, stdio: "inherit", shell: windows && !command.endsWith(".exe") });
  if (status !== 0) process.exit(status ?? 1);
}

run("npx", ["expo", "prebuild", "--platform", "android", "--clean", "--no-install"]);
run(windows ? ".\\gradlew.bat" : "./gradlew", ["app:assembleRelease", "-PreactNativeArchitectures=arm64-v8a", "--max-workers=4", "--console=plain"], android);

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const out = join(homedir(), ".neoplanner", "builds");
mkdirSync(out, { recursive: true });
const apk = join(out, `NeoPlanner-${version}.apk`);
copyFileSync(join(android, "app/build/outputs/apk/release/app-release.apk"), apk);
console.log(`\n${apk}`);

if (!process.argv.includes("--no-install")) {
  const adb = join(sdk, "platform-tools", windows ? "adb.exe" : "adb");
  // -d: the phone on the cable, never an emulator.
  run(adb, ["-d", "install", "-r", apk]);
  console.log(`${APP} ${version} is on the phone.`);
}
