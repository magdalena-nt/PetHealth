// The only module that reads, writes or clears private data stored on the device. Everything works without storage too,
// just with nothing saved for later.
import { type Account, type Dog, isAccount, isDog, isRecord } from "@/lib/dogs";
import { type Vaccination, isVaccination } from "@/lib/vaccinations";

export interface SavedDogs {
  account: Account;
  dogs: Dog[];
  /** Of all the dogs together. */
  vaccinations: Vaccination[];
  /** ISO time of the last successful check with the server. */
  refreshedAt: string;
}

/** What happened to the stored data, in this tab or in another one. */
export type CacheChange =
  /** Another tab cleared the saved dogs. The tab that clears them knows already. */
  | { kind: "cleared" }
  /** The account whose sign-out is now pending, or null once it is finished. */
  | { kind: "sign_out"; accountId: string | null };

type Listener = (change: CacheChange) => void;

// Version 1 had no vaccinations. Reading it as "none" would falsely say that nothing is due.
const FORMAT_VERSION = 2;
const RECORD_KEY = "pet-health.dogs";
const GENERATION_KEY = "pet-health.generation";
const SIGN_OUT_KEY = "pet-health.pending-sign-out";
const SIGN_IN_KEY = "pet-health.sign-in";

const listeners = new Set<Listener>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage is unavailable, so nothing was saved either.
  }
}

/** Changes with every clear. A response counts only if this is still what it was before the request. */
export function readGeneration(): number {
  return Number(read(GENERATION_KEY)) || 0;
}

function parseRecord(text: string): SavedDogs | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.version !== FORMAT_VERSION) return null;
  // Tabs can see each other's changes with a delay, so a late write may slip in just after a clear.
  if (value.generation !== readGeneration()) return null;
  const { account, dogs, vaccinations, refreshedAt } = value;
  if (!isAccount(account) || !Array.isArray(dogs) || !dogs.every(isDog)) return null;
  if (!Array.isArray(vaccinations) || !vaccinations.every(isVaccination)) return null;
  if (typeof refreshedAt !== "string" || Number.isNaN(Date.parse(refreshedAt))) return null;
  return { account, dogs, vaccinations, refreshedAt };
}

/** Offline, a page stored by an older build can meet a record saved by a newer one. It cannot read it, nor erase it. */
function isFromNewerBuild(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) && typeof value.version === "number" && value.version > FORMAT_VERSION;
  } catch {
    return false;
  }
}

export function readSavedDogs(): SavedDogs | null {
  const text = read(RECORD_KEY);
  if (text === null) return null;
  const saved = parseRecord(text);
  if (!saved && !isFromNewerBuild(text)) remove(RECORD_KEY);
  return saved;
}

/**
 * Replaces the saved dogs, unless they were cleared after `generation` was read, their account is signing out or someone
 * is signing in.
 */
export function saveDogs(generation: number, { account, dogs, vaccinations, refreshedAt }: SavedDogs) {
  if (read(SIGN_IN_KEY) !== null) return;
  if (generation !== readGeneration() || readPendingSignOut() === account.id) return;
  const record = { version: FORMAT_VERSION, generation, account, dogs, vaccinations, refreshedAt };
  // When there is no room for the new copy, the old one must not survive: it may hold dogs that are gone.
  if (!write(RECORD_KEY, JSON.stringify(record))) remove(RECORD_KEY);
}

export function clearSavedDogs() {
  remove(RECORD_KEY);
  // Written last, because it tells the other tabs that the dogs are gone.
  write(GENERATION_KEY, String(readGeneration() + 1));
}

/** The account that signed out on this device while the server does not know about it yet. */
export function readPendingSignOut(): string | null {
  return read(SIGN_OUT_KEY);
}

function notify(change: CacheChange) {
  for (const listener of listeners) listener(change);
}

/** Marks the account as signing out and clears its dogs. Returns false, changing nothing, if that cannot be stored. */
export function markSignOut(accountId: string): boolean {
  if (!write(SIGN_OUT_KEY, accountId)) return false;
  clearSavedDogs();
  notify({ kind: "sign_out", accountId });
  return true;
}

export function finishSignOut(accountId: string) {
  if (readPendingSignOut() !== accountId) return;
  remove(SIGN_OUT_KEY);
  notify({ kind: "sign_out", accountId: null });
}

/**
 * Call right before submitting a form that signs someone in. Returns false while an earlier sign-out is pending: the
 * form must wait, or that sign-out could end the new session.
 */
export function clearBeforeSignIn(): boolean {
  if (readPendingSignOut()) return false;
  // Until the server answers, other tabs still get the old account's dogs. Written first, as clearing makes them ask.
  write(SIGN_IN_KEY, "1");
  clearSavedDogs();
  return true;
}

/** Call on a page for which the server confirmed who is signed in, if anyone. Allows saving dogs again. */
export function finishSignIn() {
  if (read(SIGN_IN_KEY) === null) return;
  // Voids the answers that other tabs requested as the old account. Before the removal, so that none slips in between.
  clearSavedDogs();
  remove(SIGN_IN_KEY);
}

function handleStorage({ key, newValue }: StorageEvent) {
  // A null key means that all of the site's storage was erased. Use the event's own value: by now it may have changed.
  if (key === SIGN_OUT_KEY || key === null) notify({ kind: "sign_out", accountId: newValue });
  if (key === GENERATION_KEY || key === null) notify({ kind: "cleared" });
}

export function subscribeToCache(listener: Listener): () => void {
  if (listeners.size === 0) window.addEventListener("storage", handleStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", handleStorage);
  };
}
