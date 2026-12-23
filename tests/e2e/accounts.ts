import { fileURLToPath } from "node:url";
import { WORKERS } from "./environment";

// Fixed test accounts that exist only in local Supabase, so that repeated runs reuse them.
export const PASSWORD = "E2e-Test-Passw0rd!";

/**
 * Two accounts for each parallel worker: its own, and another whose dogs it must never see. Their sessions are shared by
 * tests and reused between runs, so never sign them out: that would end all their sessions.
 */
export function otherAccountOf(workerIndex: number): number {
  return workerIndex + WORKERS;
}

/** Accounts for the tests that really sign out. Each such test signs in on its own, to one that no other test uses. */
export function signOutEmailOf(name: string): string {
  return `e2e-sign-out-${name}@example.com`;
}

export function emailOf(index: number): string {
  return `e2e-${index + 1}@example.com`;
}

/** Where global setup saves the signed-in browser state of an account; ignored by Git. */
export function statePathOf(index: number): string {
  return fileURLToPath(new URL(`./.auth/account-${index + 1}.json`, import.meta.url));
}
