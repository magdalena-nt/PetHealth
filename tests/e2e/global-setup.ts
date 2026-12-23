import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { emailOf, statePathOf } from "./accounts";
import { WORKERS } from "./environment";
import { type StorageState, openSession, toStorageState } from "./session";

function readSavedCookies(statePath: string): Map<string, string> {
  try {
    const state = JSON.parse(readFileSync(statePath, "utf8")) as StorageState;
    return new Map(state.cookies.map(({ name, value }) => [name, value]));
  } catch {
    // First run, or an unusable file: sign in instead.
    return new Map();
  }
}

/**
 * Saves a signed-in state with an hour-long access token, so that no test has to refresh it. Local Supabase allows only
 * 30 sign-ins per 5 minutes, so an existing session is refreshed when possible.
 */
async function prepareAccount(index: number) {
  const statePath = statePathOf(index);
  const cookies = await openSession(emailOf(index), readSavedCookies(statePath));
  mkdirSync(path.dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(toStorageState(cookies)));
}

export default async function globalSetup() {
  // Each worker's own account, then its other one.
  for (let index = 0; index < 2 * WORKERS; index++) await prepareAccount(index);
}
