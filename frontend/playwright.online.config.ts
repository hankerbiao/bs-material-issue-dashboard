import { defineConfig, devices } from "@playwright/test";

const configuredBaseUrl = process.env.E2E_ONLINE_BASE_URL || "http://10.17.150.235:8095/bytedance-iqc/";
const baseURL = configuredBaseUrl.endsWith("/") ? configuredBaseUrl : `${configuredBaseUrl}/`;

export default defineConfig({
  testDir: "./e2e/online-tests",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report-online", open: "never" }],
  ],
  outputDir: "test-results-online",
  projects: [
    {
      name: "chromium-online",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },
});
