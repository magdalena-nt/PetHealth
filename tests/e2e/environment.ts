import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

// Not the port of `npm run dev`, so that both can run at once.
export const APP_URL = "http://127.0.0.1:4331";

/** The same build, set up by unreachable-supabase.vars as if Supabase were down. */
export const OUTAGE_APP_URL = "http://127.0.0.1:4332";

export const WORKERS = 3;

// The build copies .dev.vars here, and the served Worker reads it. Reading the same file keeps the tests and the app on
// one Supabase, whatever the shell or .env says.
const SERVED_VARS = fileURLToPath(new URL("../../dist/server/.dev.vars", import.meta.url));

function requireLoopback(name: string, value: string) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw new Error(`${name} must be an http(s) URL of a local service.`);
  }
  // The parser normalizes IPv4 addresses to four decimal parts.
  if (!/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname)) {
    throw new Error(`${name} points to "${url.hostname}", which is not a loopback address. Refusing to run.`);
  }
}

function readServedVars() {
  try {
    return parseEnv(readFileSync(SERVED_VARS, "utf8"));
  } catch (error) {
    throw new Error("Cannot read dist/server/.dev.vars. Create .dev.vars and run the tests with `npm run test:e2e`.", {
      cause: error,
    });
  }
}

/** Returns the served app's Supabase settings, or throws unless every service in use is local. */
export function requireLocalServices(): { url: string; key: string } {
  const { SUPABASE_URL, SUPABASE_KEY } = readServedVars();
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("SUPABASE_URL and SUPABASE_KEY must be set in .dev.vars.");
  requireLoopback("SUPABASE_URL", SUPABASE_URL);
  requireLoopback("APP_URL", APP_URL);
  // Unused here, but the other test scripts accept it: do not let anyone believe that a hosted app was tested.
  if (process.env.BASE_URL) requireLoopback("BASE_URL", process.env.BASE_URL);
  return { url: SUPABASE_URL, key: SUPABASE_KEY };
}
