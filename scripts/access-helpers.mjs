// Shared by the access checks in dogs-access.mjs and vaccinations-access.mjs: reporting, connections and sign-in.
// readConfig() refuses non-local services, so call it before anything that connects.

import { randomUUID } from "node:crypto";
import { URL, fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const PERMISSION_DENIED = "42501";
export const CHECK_VIOLATION = "23514";
export const UNIQUE_VIOLATION = "23505";
export const NOT_NULL_VIOLATION = "23502";

// The server accepts past dates up to one day after the UTC date, so utcDate(1) is the latest it accepts.
export const utcDate = (daysAhead) => new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);

let failed = 0;

export const failedChecks = () => failed;

export function check(name, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed++;
    console.log(`      received ${detail}`);
  }
}

export function describe({ status, error, data }) {
  return error ? `${status} ${error.code ?? "(no code)"} ${error.message}` : `${status} ${JSON.stringify(data)}`;
}

export function checkRows(name, result, matches) {
  check(name, !result.error && Array.isArray(result.data) && matches(result.data), describe(result));
}

export function checkError(name, result, code) {
  check(name, result.error?.code === code, describe(result));
}

// RLS violations share this code but have another message; here the missing grant itself must be the reason.
export function checkNoGrant(name, result) {
  const denied = result.error?.code === PERMISSION_DENIED && result.error.message.startsWith("permission denied");
  check(name, denied, describe(result));
}

// The opposite case: the grants allow the statement, and the row-level policy refuses the row.
export function checkRlsRefusal(name, result) {
  const refused =
    result.error?.code === PERMISSION_DENIED && result.error.message.includes("row-level security policy");
  check(name, refused, describe(result));
}

function loadEnvFile() {
  try {
    // Does not replace variables that are already set.
    process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function requireLoopback(name, value) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    throw new Error(`${name} must be an http(s) URL of a local service.`);
  }
  // The parser normalizes IPv4 addresses to four decimal parts.
  if (!/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(url.hostname)) {
    throw new Error(`${name} points to "${url.hostname}", which is not a loopback address. Refusing to run.`);
  }
}

export function readConfig() {
  loadEnvFile();
  const { SUPABASE_URL, SUPABASE_KEY, BASE_URL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("SUPABASE_URL and SUPABASE_KEY must be set.");
  requireLoopback("SUPABASE_URL", SUPABASE_URL);
  if (BASE_URL) requireLoopback("BASE_URL", BASE_URL);
  return { url: SUPABASE_URL, key: SUPABASE_KEY, baseUrl: BASE_URL };
}

export function connect({ url, key }) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function signUp(config, label) {
  const client = connect(config);
  const email = `dogs-access-${label}-${randomUUID()}@example.com`;
  const password = `Aa1!${randomUUID()}`;
  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(`Could not create the ${label} account: ${error.message}`);
  if (!data.session) throw new Error(`The ${label} account has no session; local email confirmation must be off.`);
  return { client, id: data.user.id, email, password };
}

export function connectToApp(baseUrl, cookies = "") {
  const { origin } = new URL(baseUrl);
  return async (method, path, { body, type = "application/json", from = origin } = {}) => {
    const response = await fetch(origin + path, {
      method,
      redirect: "manual",
      headers: {
        Origin: from,
        ...(cookies ? { Cookie: cookies } : {}),
        ...(body === undefined ? {} : { "Content-Type": type }),
      },
      body: body === undefined || typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // Not JSON; the checks below report the text.
    }
    return { status: response.status, headers: response.headers, text, json };
  };
}

export async function signInToApp(baseUrl, { email, password }) {
  const { status, headers } = await connectToApp(baseUrl)("POST", "/api/auth/signin", {
    type: "application/x-www-form-urlencoded",
    body: new URLSearchParams({ email, password }).toString(),
  });
  const cookies = headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter((pair) => !pair.endsWith("="));
  if (status !== 302 || headers.get("location") !== "/dashboard" || !cookies.length) {
    throw new Error(`Could not sign in through the app (status ${status}). Does it use the same local Supabase?`);
  }
  return connectToApp(baseUrl, cookies.join("; "));
}

export function checkApi(name, response, status, matches = () => true) {
  const { headers, text, json } = response;
  const isExpectedFormat =
    headers.get("cache-control") === "no-store" &&
    (status === 204 ? text === "" : json !== null && headers.get("content-type")?.startsWith("application/json"));
  const ok = response.status === status && isExpectedFormat && !text.includes("owner_id") && matches(json);
  check(`API: ${name}`, Boolean(ok), `${response.status} ${headers.get("cache-control")} ${text.slice(0, 300)}`);
}
