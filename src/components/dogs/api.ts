// The browser's side of /api/dogs. A response counts only if it has the shape the app's own API sends, because a captive
// portal or a proxy can answer in its place. Everything else, including a timeout, is a failed check.
import type { Dog, DogFieldError, DogFieldErrors, DogValues } from "@/lib/dogs";

const TIMEOUT_MS = 10_000;

export interface Account {
  id: string;
  email?: string;
}

/** "signed_out" is confirmed by the API; "failed" says nothing about the session or about whether a write was stored. */
type NoAnswer = { kind: "failed" } | { kind: "signed_out" };

export type LoadResult = { kind: "loaded"; account: Account; dogs: Dog[] } | NoAnswer;
export type SaveResult =
  | { kind: "saved" | "conflict"; dog: Dog }
  | { kind: "invalid"; errors: DogFieldErrors }
  | { kind: "id_taken" | "not_found" }
  | NoAnswer;
export type RemoveResult = { kind: "removed" } | NoAnswer;

interface Answer {
  status: number;
  body: Record<string, unknown>;
}

const FAILED: NoAnswer = { kind: "failed" };
const FIELD_ERRORS: DogFieldError[] = ["required", "too_long", "invalid", "too_early", "in_future"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isDog(value: unknown): value is Dog {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    isTextOrNull(value.breed) &&
    isTextOrNull(value.birth_date) &&
    typeof value.version === "number" &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

function isAccount(value: unknown): value is Account {
  return (
    isRecord(value) && typeof value.id === "string" && (value.email === undefined || typeof value.email === "string")
  );
}

async function send(method: string, path: string, body?: unknown): Promise<Answer | null> {
  try {
    const response = await fetch(path, {
      method,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 204) return { status: 204, body: {} };
    const json: unknown = await response.json();
    return isRecord(json) ? { status: response.status, body: json } : null;
  } catch {
    return null;
  }
}

function hasError({ status, body }: Answer, expectedStatus: number, code: string): boolean {
  return status === expectedStatus && isRecord(body.error) && body.error.code === code;
}

function isSignedOut(answer: Answer): boolean {
  return hasError(answer, 401, "unauthenticated");
}

function readFieldErrors({ body }: Answer): DogFieldErrors {
  const errors: DogFieldErrors = {};
  if (!isRecord(body.error) || !isRecord(body.error.fields)) return errors;
  for (const field of ["name", "breed", "birth_date"] as const) {
    const code = body.error.fields[field];
    const known = FIELD_ERRORS.find((error) => error === code);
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
  if (hasError(answer, 422, "invalid")) return { kind: "invalid", errors: readFieldErrors(answer) };
  return FAILED;
}

export async function loadDogs(): Promise<LoadResult> {
  const answer = await send("GET", "/api/dogs");
  if (!answer) return FAILED;
  if (isSignedOut(answer)) return { kind: "signed_out" };
  const { account, dogs } = answer.body;
  if (answer.status !== 200 || !isAccount(account) || !Array.isArray(dogs) || !dogs.every(isDog)) return FAILED;
  return { kind: "loaded", account, dogs };
}

/** Repeating a create with the same id returns the stored dog instead of adding another. */
export async function createDog(id: string, values: DogValues): Promise<SaveResult> {
  return readSaveResult(await send("POST", "/api/dogs", { id, ...values }));
}

export async function updateDog({ id, version }: Dog, values: DogValues): Promise<SaveResult> {
  return readSaveResult(await send("PATCH", `/api/dogs/${id}`, { version, ...values }));
}

export async function removeDog({ id }: Dog): Promise<RemoveResult> {
  const answer = await send("DELETE", `/api/dogs/${id}`);
  if (!answer) return FAILED;
  if (isSignedOut(answer)) return { kind: "signed_out" };
  return answer.status === 204 || hasError(answer, 404, "not_found") ? { kind: "removed" } : FAILED;
}

export function goToSignIn(): void {
  window.location.assign("/auth/signin");
}
