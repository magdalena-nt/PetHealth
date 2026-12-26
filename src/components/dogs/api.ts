// The browser's side of /api/dogs, with the parts it shares with /api/vaccinations. A response counts only if it has the
// shape the app's own API sends, because a captive portal or a proxy can answer in its place. Everything else, including
// a timeout, is a failed check.
import {
  type Account,
  type Dog,
  type DogFieldError,
  type DogFieldErrors,
  type DogValues,
  isAccount,
  isDog,
  isRecord,
} from "@/lib/dogs";
import { TIMEOUT_MS, startTimeout } from "@/lib/request-timeout";
import { type Vaccination, isVaccination } from "@/lib/vaccinations";

/** "signed_out" is confirmed by the API; "failed" says nothing about the session or about whether a write was stored. */
export type NoAnswer = { kind: "failed" } | { kind: "signed_out" };

export type LoadResult = { kind: "loaded"; account: Account; dogs: Dog[]; vaccinations: Vaccination[] } | NoAnswer;
export type SaveResult =
  | { kind: "saved" | "conflict"; dog: Dog }
  | { kind: "invalid"; errors: DogFieldErrors }
  | { kind: "id_taken" | "not_found" }
  | NoAnswer;
export type RemoveResult = { kind: "removed" } | NoAnswer;

export interface Answer {
  status: number;
  body: Record<string, unknown>;
}

export const FAILED: NoAnswer = { kind: "failed" };
export const FIELD_ERRORS: DogFieldError[] = ["required", "too_long", "invalid", "too_early", "in_future"];

interface SendOptions {
  body?: unknown;
  signal?: AbortSignal;
}

export async function send(method: string, path: string, { body, signal }: SendOptions = {}): Promise<Answer | null> {
  const timeout = startTimeout(TIMEOUT_MS, signal);
  try {
    const response = await fetch(path, {
      method,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: timeout.signal,
    });
    if (response.status === 204) return { status: 204, body: {} };
    const json: unknown = await response.json();
    return isRecord(json) ? { status: response.status, body: json } : null;
  } catch {
    return null;
  } finally {
    timeout.clear();
  }
}

export function hasError({ status, body }: Answer, expectedStatus: number, code: string): boolean {
  return status === expectedStatus && isRecord(body.error) && body.error.code === code;
}

export function isSignedOut(answer: Answer): boolean {
  return hasError(answer, 401, "unauthenticated");
}

export function readFieldErrors<Field extends string, Code extends string>(
  { body }: Answer,
  fields: readonly Field[],
  codes: readonly Code[],
): Partial<Record<Field, Code>> {
  const errors: Partial<Record<Field, Code>> = {};
  if (!isRecord(body.error) || !isRecord(body.error.fields)) return errors;
  for (const field of fields) {
    const code = body.error.fields[field];
    const known = codes.find((error) => error === code);
    if (known) errors[field] = known;
  }
  return errors;
}

function readSaveResult(answer: Answer | null): SaveResult {
  if (!answer) return FAILED;
  const { status, body } = answer;
  if (status === 200 || status === 201) return isDog(body.dog) ? { kind: "saved", dog: body.dog } : FAILED;
  if (isSignedOut(answer)) return { kind: "signed_out" };
  if (hasError(answer, 409, "conflict") && isDog(body.dog)) return { kind: "conflict", dog: body.dog };
  if (hasError(answer, 409, "id_taken")) return { kind: "id_taken" };
  if (hasError(answer, 404, "not_found")) return { kind: "not_found" };
  if (hasError(answer, 422, "invalid")) {
    return { kind: "invalid", errors: readFieldErrors(answer, ["name", "breed", "birth_date"], FIELD_ERRORS) };
  }
  return FAILED;
}

export async function loadDogs(signal: AbortSignal): Promise<LoadResult> {
  const answer = await send("GET", "/api/dogs", { signal });
  if (!answer) return FAILED;
  if (isSignedOut(answer)) return { kind: "signed_out" };
  const { account, dogs, vaccinations } = answer.body;
  if (answer.status !== 200 || !isAccount(account) || !Array.isArray(dogs) || !dogs.every(isDog)) return FAILED;
  if (!Array.isArray(vaccinations) || !vaccinations.every(isVaccination)) return FAILED;
  return { kind: "loaded", account, dogs, vaccinations };
}

/** Repeating a create with the same id returns the stored dog instead of adding another. */
export async function createDog(id: string, values: DogValues): Promise<SaveResult> {
  return readSaveResult(await send("POST", "/api/dogs", { body: { id, ...values } }));
}

export async function updateDog({ id, version }: Dog, values: DogValues): Promise<SaveResult> {
  return readSaveResult(await send("PATCH", `/api/dogs/${id}`, { body: { version, ...values } }));
}

/** A record that is already gone counts as removed. */
export async function sendRemoval(path: string): Promise<RemoveResult> {
  const answer = await send("DELETE", path);
  if (!answer) return FAILED;
  if (isSignedOut(answer)) return { kind: "signed_out" };
  return answer.status === 204 || hasError(answer, 404, "not_found") ? { kind: "removed" } : FAILED;
}

export function removeDog({ id }: Dog): Promise<RemoveResult> {
  return sendRemoval(`/api/dogs/${id}`);
}

export function goToSignIn(): void {
  window.location.assign("/auth/signin");
}
