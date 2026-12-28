/**
 * `pnpm build:setup`: the desktop app, its ordinary installer, and the setup window around it.
 * The result is apps/setup/dist/NeoPlanner-<version>-setup.exe, the file to give people.
 */
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const run = (command, cwd, env = {}) => execSync(command, { cwd, stdio: "inherit", env: { ...process.env, ...env } });

// These make test builds; a file for other people never carries them.
for (const name of ["VITE_DB_FILE", "PLANNER_API_URL", "PLANNER_SYNC_URL", "SETUP_PRODUCT", "SETUP_PAYLOAD"]) {
  if (process.env[name]) throw new Error(`${name} is set: this would build a test version`);
}

const target = at("../desktop/src-tauri/target");
const { productName, version } = JSON.parse(readFileSync(at("../desktop/src-tauri/tauri.conf.json"), "utf8"));

run("pnpm tauri build --bundles nsis", at("../desktop"));
run("cargo build --release --locked", at("."), { CARGO_TARGET_DIR: target });

mkdirSync(at("dist"), { recursive: true });
const file = at(`dist/${productName}-${version}-setup.exe`);
copyFileSync(`${target}/release/neoplanner-setup.exe`, file);
console.log(`\n${file}`);
