import { defineConfig, devices } from "@playwright/test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(frontendDir, "..");
const databasePath = process.env.E2E_DB_PATH;
const backendPort = process.env.E2E_BACKEND_PORT;
const frontendPort = process.env.E2E_FRONTEND_PORT;

if (!databasePath || !backendPort || !frontendPort) {
  throw new Error("Run E2E tests through `npm run test:e2e` to get isolated services and a database.");
}

const backendOrigin = `http://127.0.0.1:${backendPort}`;
const frontendOrigin = `http://127.0.0.1:${frontendPort}`;

export default defineConfig({
  testDir: "./e2e/tests",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  outputDir: "test-results",
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  use: {
    baseURL: frontendOrigin,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  webServer: [
    {
      command: "go run ./cmd/server",
      cwd: resolve(repoRoot, "backend"),
      url: `${backendOrigin}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: backendPort,
        DB_PATH: databasePath,
      },
    },
    {
      command: `npm run dev -- --host 127.0.0.1 --port ${frontendPort} --strictPort`,
      cwd: frontendDir,
      url: `${frontendOrigin}/`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: { ...process.env, VITE_BASE_PATH: "/", VITE_API_PROXY_TARGET: backendOrigin },
    },
  ],
});
