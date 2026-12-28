import { generateKeyPairSync } from "node:crypto";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { serviceAccount } from "./fake-google";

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
    expect(config.fcm).toBeUndefined();
    expect(loadConfig({ ...base, FCM_SERVICE_ACCOUNT: "  " })).toMatchObject({ fcm: undefined, fcmProblem: undefined });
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

  it("reads Google's credential, as JSON or in base64", () => {
    const file = serviceAccount();
    for (const FCM_SERVICE_ACCOUNT of [file, Buffer.from(file).toString("base64")]) {
      const { fcm } = loadConfig({ ...base, FCM_SERVICE_ACCOUNT });
      expect(fcm).toMatchObject({ projectId: "planner-test", clientEmail: "push@planner-test.iam.gserviceaccount.com" });
    }
  });

  it("with a bad credential for Google, the server still runs, and says what's wrong without showing it", () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const cases: [string, RegExp][] = [
      ["SECRET", /isn't a service account key file/],
      ['{"private_key":"SECRET', /isn't a service account key file/],
      ["null", /isn't a service account key file/],
      ['{"project_info":{"project_id":"SECRET"}}', /"type" must be "service_account"/],
      [serviceAccount({ client_email: undefined }), /has no "client_email"/],
      [serviceAccount({ private_key: "-----BEGIN PRIVATE KEY----- SECRET" }), /"private_key" that can't be read/],
      [serviceAccount({ private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }), /isn't RSA/],
    ];
    for (const [FCM_SERVICE_ACCOUNT, problem] of cases) {
      const config = loadConfig({ ...base, FCM_SERVICE_ACCOUNT });
      expect(config.fcm).toBeUndefined();
      expect(config.fcmProblem).toMatch(problem);
      expect(config.fcmProblem).toContain("FCM_SERVICE_ACCOUNT");
      expect(inspect(config, { depth: 9 })).not.toMatch(/SECRET|MII/);
    }
    expect(inspect(loadConfig({ ...base, FCM_SERVICE_ACCOUNT: serviceAccount() }), { depth: 9 })).not.toContain("MII");
  });

  it("lists every problem at once", () => {
    expect(() => loadConfig({ BETTER_AUTH_SECRET: "short", PORT: "abc" })).toThrow(
      /DATABASE_URL is required[\s\S]*at least 32 characters[\s\S]*PORT must be/,
    );
  });
});
