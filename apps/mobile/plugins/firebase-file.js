const { existsSync } = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");

/**
 * Firebase's file, for the reminders (docs/MOBILE.md "Firebase, once"). Not a secret, but this repo is
 * public, so it's kept with the signing key. Without it "NeoPlanner Dev" builds and works, with no
 * reminders; the real app isn't built.
 */
exports.firebaseFile = (production) => {
  const file = join(homedir(), ".neoplanner", "google-services.json");
  if (existsSync(file)) return file;
  if (production) throw new Error(`There's no ${file}: the app would have no reminders`);
  return undefined;
};
