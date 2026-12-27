import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

const base = { DATABASE_URL: "postgres://u:p@localhost/db", BETTER_AUTH_SECRET: "x".repeat(32) };

describe("loadConfig", () => {
  it("has development defaults for everything but the database and the secret", () => {
    const config = loadConfig(base);
    expect(config.publicUrl).toBe("http://localhost:3000");
    expect(config.port).toBe(3000);
    expect(config.powersyncAudience).toBe("powersync-dev");
    expect(config.trustedOrigins).toEqual(["http://tauri.localhost", "http://localhost:1420"]);
    expect(config.trustedProxies).toEqual([]);
    expect(config.signInPerMinute).toBe(5);
  });

  it("reads lists and trims the public URL", () => {
    const config = loadConfig({
      ...base,
      BETTER_AUTH_URL: "https://api.planner.example/",
      TRUSTED_ORIGINS: "http://tauri.localhost, https://app.example",
      TRUSTED_PROXIES: "10.0.1.0/24",
    });
    expect(config.publicUrl).toBe("https://api.planner.example");
    expect(config.trustedOrigins).toEqual(["http://tauri.localhost", "https://app.example"]);
    expect(config.trustedProxies).toEqual(["10.0.1.0/24"]);
  });

  it("lists every problem at once", () => {
    expect(() => loadConfig({ BETTER_AUTH_SECRET: "short", PORT: "abc" })).toThrow(
      /DATABASE_URL is required[\s\S]*at least 32 characters[\s\S]*PORT must be/,
    );
  });
});
