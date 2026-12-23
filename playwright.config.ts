import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { APP_URL, OUTAGE_APP_URL, WORKERS, requireLocalServices } from "./tests/e2e/environment";

// Runs before the server starts and before any account is created.
requireLocalServices();

// An absolute path, because Wrangler looks for a relative one next to its own configuration.
const OUTAGE_VARS = fileURLToPath(new URL("tests/e2e/unreachable-supabase.vars", import.meta.url));

/** Serves the production build, because the service worker exists only there. `npm run test:e2e` builds it first. */
function serveBuild(appUrl: string, options = "") {
  const { hostname, port } = new URL(appUrl);
  return {
    command: `npx wrangler dev --config dist/server/wrangler.json --local --ip ${hostname} --port ${port} --show-interactive-dev-session false ${options}`,
    url: `${appUrl}/icons/paw.svg`,
    // Never test against an unknown server that happens to use this port.
    reuseExistingServer: false,
    timeout: 60_000,
    env: { WRANGLER_SEND_METRICS: "false" },
  };
}

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  // Each parallel worker has its own account, so this is also the number of accounts.
  workers: WORKERS,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    ...devices["Pixel 7"],
    // The full browser in its headless mode, as service workers and installation behave differently in the headless shell.
    channel: "chromium",
    baseURL: APP_URL,
    locale: "pl-PL",
    timezoneId: "Europe/Warsaw",
    // page.route() can miss requests of a page that a service worker controls. The tests of the worker itself allow it.
    serviceWorkers: "block",
    trace: "retain-on-failure",
  },
  webServer: [
    serveBuild(APP_URL),
    serveBuild(OUTAGE_APP_URL, `--env-file "${OUTAGE_VARS}" --host pet-health.test --upstream-protocol https`),
  ],
});
