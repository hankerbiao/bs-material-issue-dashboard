import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = dirname(dirname(fileURLToPath(import.meta.url)));
const tempDir = mkdtempSync(join(tmpdir(), "bs-issue-portal-e2e-"));
const playwrightCli = resolve(frontendDir, "node_modules/@playwright/test/cli.js");
async function findFreePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a local port");
  await new Promise((resolveClose, reject) => {
    server.close((error) => (error ? reject(error) : resolveClose()));
  });
  return address.port;
}

const backendPort = await findFreePort();
let frontendPort = await findFreePort();
while (frontendPort === backendPort) frontendPort = await findFreePort();
const backendOrigin = `http://127.0.0.1:${backendPort}`;
const child = spawn(process.execPath, [playwrightCli, "test", ...process.argv.slice(2)], {
  cwd: frontendDir,
  env: {
    ...process.env,
    E2E_DB_PATH: join(tempDir, "portal.db"),
    E2E_BACKEND_PORT: String(backendPort),
    E2E_FRONTEND_PORT: String(frontendPort),
    JWT_SECRET: randomBytes(32).toString("hex"),
    VITE_BASE_PATH: "/",
    VITE_API_PROXY_TARGET: backendOrigin,
  },
  stdio: "inherit",
});

let exitCode = 1;
try {
  exitCode = await new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolveExit(code ?? (signal ? 1 : 0)));
  });
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

process.exitCode = exitCode;
