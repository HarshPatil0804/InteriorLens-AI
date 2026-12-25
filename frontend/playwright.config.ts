import { defineConfig } from "@playwright/test";

const development = process.env.TEST_DEV === "1";
const baseURL = "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: "list",
  use: {
    baseURL,
    channel: process.env.BROWSER_CHANNEL || "msedge",
    deviceScaleFactor: 1,
    serviceWorkers: "block",
  },
  webServer: {
    command: development ? "npm run dev" : "npm run start",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "pipe",
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: "3000",
      // Deterministic, non-secret provider settings for browser tests. The
      // external provider is always mocked in these specs; no live account or
      // email is used. Server runtime reads these values (not baked at build).
      NEXT_PUBLIC_SUPABASE_URL: "https://project-ref.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_e2e_test_key_1234567890",
    },
  },
});
