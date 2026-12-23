import { fileURLToPath } from "node:url";

// Fixed test accounts that exist only in local Supabase, so that repeated runs reuse them.
export const PASSWORD = "E2e-Test-Passw0rd!";

export function emailOf(index: number): string {
  return `e2e-${index + 1}@example.com`;
}

/** Where global setup saves the signed-in browser state of an account; ignored by Git. */
export function statePathOf(index: number): string {
  return fileURLToPath(new URL(`./.auth/account-${index + 1}.json`, import.meta.url));
}
