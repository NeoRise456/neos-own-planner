/**
 * The database file, inside the app's data folder.
 *
 * VITE_DB_FILE=planner-test.db pnpm dev → a throwaway database for trying things. It also works
 * for a test release build (set when building), so the installed app's own file is never touched;
 * a normal build (no VITE_DB_FILE) always uses planner.db.
 *
 * Each file has its own stored session (src-tauri/src/account.rs).
 */
export const DB_FILE = import.meta.env.VITE_DB_FILE ?? (import.meta.env.DEV ? "planner-dev.db" : "planner.db");
