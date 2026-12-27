/** Small helpers for the account scripts: flags, and a password prompt that doesn't echo. */
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { createAuth } from "../src/auth";
import { loadConfig } from "../src/config";
import { createPool } from "../src/db";

export function flags<T extends Record<string, { type: "string" }>>(options: T) {
  return parseArgs({ options, strict: true }).values as { [K in keyof T]?: string };
}

/**
 * Reads a password: typed at a hidden prompt (twice) in a terminal, or the
 * first line of stdin when piped (`echo "$PW" | pnpm … user:create …`).
 * Never a command-line flag, so it doesn't end up in the shell history.
 */
export async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin });
    for await (const line of rl) {
      rl.close();
      return line;
    }
    throw new Error("No password on stdin");
  }
  const first = await hiddenPrompt("Password: ");
  const second = await hiddenPrompt("Repeat password: ");
  if (first !== second) throw new Error("The passwords don't match");
  return first;
}

function hiddenPrompt(question: string): Promise<string> {
  return new Promise((resolve) => {
    const output = process.stdout;
    const rl = createInterface({ input: process.stdin, output, terminal: true });
    let muted = false;
    // Swallow everything readline echoes once the question is written.
    const write = output.write.bind(output);
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (!muted) write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

/** Runs `work` with an auth instance on the configured database, then closes the pool. */
export async function withAuth<T>(
  work: (auth: ReturnType<typeof createAuth>) => Promise<T>,
  options: { allowSignUp?: boolean } = {},
): Promise<T> {
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  try {
    return await work(createAuth(config, pool, options));
  } finally {
    await pool.end();
  }
}

export function fail(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exit(1);
}
