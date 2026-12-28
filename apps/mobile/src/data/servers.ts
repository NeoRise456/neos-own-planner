/**
 * Which servers this app talks to. The real ones only from the installed "NeoPlanner": its
 * package name is read from Android itself (it's in the path of the app's own folder), because
 * the build's variables or Metro's could say something else than what's installed. Everything
 * else stays on the PC, reached over the cable (`adb reverse`, docs/MOBILE.md).
 */
import { ANDROID_DATABASE_PATH } from "@op-engineering/op-sqlite";

const PRODUCTION_FOLDER = "/com.neo.planner/";

export const production = !__DEV__ && String(ANDROID_DATABASE_PATH).includes(PRODUCTION_FOLDER);

export const SERVERS = production
  ? { apiUrl: "https://api.planner.neomaticlabs.com", syncUrl: "https://sync.planner.neomaticlabs.com" }
  : { apiUrl: "http://localhost:3000", syncUrl: "http://localhost:8080" };
