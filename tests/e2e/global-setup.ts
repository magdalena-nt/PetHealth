import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { BrowserContextOptions } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { PASSWORD, emailOf, statePathOf } from "./accounts";
import { APP_URL, WORKERS, requireLocalServices } from "./environment";

type StorageState = Exclude<BrowserContextOptions["storageState"], string | undefined>;

function readSavedCookies(statePath: string): Map<string, string> {
  try {
    const state = JSON.parse(readFileSync(statePath, "utf8")) as StorageState;
    return new Map(state.cookies.map(({ name, value }) => [name, value]));
  } catch {
    // First run, or an unusable file: sign in instead.
    return new Map();
  }
}

function saveCookies(statePath: string, cookies: Map<string, string>) {
  const state: StorageState = {
    cookies: Array.from(cookies, ([name, value]) => ({
      name,
      value,
      domain: new URL(APP_URL).hostname,
      path: "/",
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    })),
    origins: [],
  };
  mkdirSync(path.dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state));
}

/**
 * Saves a signed-in state with an hour-long access token, so that no test has to refresh it. Local Supabase allows only
 * 30 sign-ins per 5 minutes, so an existing session is refreshed when possible.
 */
async function prepareAccount(index: number) {
  const { url, key } = requireLocalServices();
  const statePath = statePathOf(index);
  const cookies = readSavedCookies(statePath);
  // The app's own library writes the cookies, so they have exactly the format the app reads.
  const { auth } = createServerClient(url, key, {
    cookies: {
      getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
      setAll(changes) {
        for (const { name, value } of changes) {
          if (value) cookies.set(name, value);
          else cookies.delete(name);
        }
      },
    },
  });

  const isRestored = cookies.size > 0 && !(await auth.refreshSession()).error;
  if (!isRestored) {
    const credentials = { email: emailOf(index), password: PASSWORD };
    let { error } = await auth.signInWithPassword(credentials);
    if (error?.code === "invalid_credentials") ({ error } = await auth.signUp(credentials));
    if (error) throw new Error(`Could not sign in ${credentials.email}: ${error.message}`);
  }
  if (cookies.size === 0) {
    throw new Error(`${emailOf(index)} has no session; local email confirmation must be off.`);
  }
  saveCookies(statePath, cookies);
}

export default async function globalSetup() {
  for (let index = 0; index < WORKERS; index++) await prepareAccount(index);
}
