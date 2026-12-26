// Shared by the server and the browser: do not import server-only modules here.
import type { Tables } from "@/lib/database.types";

export type Dog = Omit<Tables<"dogs">, "owner_id">;
export type DogValues = Pick<Dog, "name" | "breed" | "birth_date">;

export interface Account {
  id: string;
  email?: string;
}

export type DogFieldError = "required" | "too_long" | "invalid" | "too_early" | "in_future";
export type DogFieldErrors = Partial<Record<keyof DogValues, DogFieldError>>;

export type ParsedDog = { values: DogValues; errors: null } | { values: null; errors: DogFieldErrors };

export const MAX_TEXT_LENGTH = 80;
/** For every date in the past: a birth date or the day of a vaccination. */
export const EARLIEST_DATE = "1980-01-01";
export const EARLIEST_BIRTH_DATE = EARLIEST_DATE;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

export function isDog(value: unknown): value is Dog {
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

export function isAccount(value: unknown): value is Account {
  return (
    isRecord(value) && typeof value.id === "string" && (value.email === undefined || typeof value.email === "string")
  );
}

export type ParsedField<E = DogFieldError> =
  { value: string | null; error?: undefined } | { value?: undefined; error: E };

export function parseText(input: unknown): ParsedField {
  if (input === undefined || input === null) return { value: null };
  if (typeof input !== "string") return { error: "invalid" };
  // Postgres text cannot hold U+0000 or half of a surrogate pair.
  if (input.includes("\0") || /\p{Surrogate}/u.test(input)) return { error: "invalid" };
  const value = input.trim();
  // Count code points, as char_length() does in the database.
  if (Array.from(value).length > MAX_TEXT_LENGTH) return { error: "too_long" };
  return { value: value || null };
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Some engines roll 30 February over to March instead of rejecting it.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function parseCalendarDate(input: unknown): ParsedField {
  if (input === undefined || input === null) return { value: null };
  if (typeof input !== "string") return { error: "invalid" };
  const value = input.trim();
  if (!value) return { value: null };
  return isCalendarDate(value) ? { value } : { error: "invalid" };
}

export function parsePastDate(input: unknown, latest: string): ParsedField {
  const date = parseCalendarDate(input);
  if (!date.value) return date;
  if (date.value < EARLIEST_DATE) return { error: "too_early" };
  if (date.value > latest) return { error: "in_future" };
  return date;
}

/**
 * Validates a dog's editable fields. `latestBirthDate` (YYYY-MM-DD) is the device's local date in the form and
 * `latestServerDate()` on the server.
 */
export function parseDog(input: Partial<Record<keyof DogValues, unknown>>, latestBirthDate: string): ParsedDog {
  const name = parseText(input.name);
  const breed = parseText(input.breed);
  const birthDate = parsePastDate(input.birth_date, latestBirthDate);

  const errors: DogFieldErrors = {};
  if (name.error) errors.name = name.error;
  else if (!name.value) errors.name = "required";
  if (breed.error) errors.breed = breed.error;
  if (birthDate.error) errors.birth_date = birthDate.error;

  if (!name.value || breed.value === undefined || birthDate.value === undefined) return { values: null, errors };
  return { values: { name: name.value, breed: breed.value, birth_date: birthDate.value }, errors: null };
}

/** One day after the UTC date, because just after midnight in Poland the UTC date is still yesterday. */
export function latestServerDate(now = new Date()): string {
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export const polish = new Intl.Collator("pl");

export function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** List order: name in Polish collation, then the oldest profile, then id. */
export function compareDogs(a: Dog, b: Dog): number {
  return (
    polish.compare(a.name, b.name) ||
    // The API's UTC timestamps sort as text; Date would drop their microseconds.
    compareStrings(a.created_at, b.created_at) ||
    compareStrings(a.id, b.id)
  );
}
