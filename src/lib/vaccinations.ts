// Shared by the server and the browser: do not import server-only modules here.
// Dates are YYYY-MM-DD text, so they compare as text and no time zone can shift them.
import type { Tables } from "@/lib/database.types";
import {
  type Dog,
  type DogFieldError,
  type ParsedField,
  compareStrings,
  isRecord,
  isTextOrNull,
  parseCalendarDate,
  parsePastDate,
  parseText,
  polish,
} from "@/lib/dogs";

/** In the order in which the owner chooses from them. The database accepts the same keys. */
export const VACCINATION_TYPES = {
  rabies: { name: "Wścieklizna", intervalMonths: 12 },
  core: { name: "Podstawowe (choroby zakaźne)", intervalMonths: 12 },
  leptospirosis: { name: "Leptospiroza", intervalMonths: 12 },
  kennel_cough: { name: "Kaszel kenelowy", intervalMonths: 12 },
  lyme: { name: "Borelioza", intervalMonths: 12 },
  other: { name: "Inne", intervalMonths: 12 },
};

export type VaccinationType = keyof typeof VACCINATION_TYPES;
export type Vaccination = Omit<Tables<"vaccinations">, "type"> & { type: VaccinationType };
export type VaccinationValues = Pick<Vaccination, "type" | "custom_name" | "given_on" | "next_due_on">;

export type VaccinationFieldError = DogFieldError | "not_after_given" | "too_late";
export type VaccinationFieldErrors = Partial<Record<keyof VaccinationValues, VaccinationFieldError>>;

export type ParsedVaccination =
  { values: VaccinationValues; errors: null } | { values: null; errors: VaccinationFieldErrors };

export type ReminderStatus = "overdue" | "upcoming";

export interface Reminder {
  dog: Dog;
  vaccination: Vaccination;
  dueOn: string;
  status: ReminderStatus;
}

const MAX_NEXT_DATE_MONTHS = 10 * 12;
const REMINDER_DAYS = 30;

export function isVaccinationType(value: unknown): value is VaccinationType {
  return typeof value === "string" && Object.hasOwn(VACCINATION_TYPES, value);
}

export function isVaccination(value: unknown): value is Vaccination {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.dog_id === "string" &&
    isVaccinationType(value.type) &&
    isTextOrNull(value.custom_name) &&
    typeof value.given_on === "string" &&
    isTextOrNull(value.next_due_on) &&
    typeof value.version === "number" &&
    typeof value.created_at === "string" &&
    typeof value.updated_at === "string"
  );
}

/** The same day in another month, or that month's last day when it is shorter. */
function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  // Day 0 of the following month is the last day of the target month.
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** `givenOn` must be a valid date. */
export function suggestNextDate(type: VaccinationType, givenOn: string): string {
  return addMonths(givenOn, VACCINATION_TYPES[type].intervalMonths);
}

function parseCustomName(input: unknown, type: VaccinationType | null): ParsedField {
  const name = parseText(input);
  if (name.error || !type) return name;
  if (type === "other") return name.value ? name : { error: "required" };
  return name.value ? { error: "invalid" } : name;
}

function parseNextDate(input: unknown, givenOn: string | null | undefined): ParsedField<VaccinationFieldError> {
  const nextDate = parseCalendarDate(input);
  if (!nextDate.value || !givenOn) return nextDate;
  if (nextDate.value <= givenOn) return { error: "not_after_given" };
  if (nextDate.value > addMonths(givenOn, MAX_NEXT_DATE_MONTHS)) return { error: "too_late" };
  return nextDate;
}

/**
 * Validates a vaccination's editable fields. `latestGivenDate` (YYYY-MM-DD) is the device's local date in the form and
 * `latestServerDate()` on the server.
 */
export function parseVaccination(
  input: Partial<Record<keyof VaccinationValues, unknown>>,
  latestGivenDate: string,
): ParsedVaccination {
  const type = isVaccinationType(input.type) ? input.type : null;
  const customName = parseCustomName(input.custom_name, type);
  const givenOn = parsePastDate(input.given_on, latestGivenDate);
  const nextDueOn = parseNextDate(input.next_due_on, givenOn.value);

  const errors: VaccinationFieldErrors = {};
  if (!type) errors.type = (input.type ?? "") === "" ? "required" : "invalid";
  if (customName.error) errors.custom_name = customName.error;
  if (givenOn.error) errors.given_on = givenOn.error;
  else if (!givenOn.value) errors.given_on = "required";
  if (nextDueOn.error) errors.next_due_on = nextDueOn.error;

  if (!type || customName.value === undefined || !givenOn.value || nextDueOn.value === undefined) {
    return { values: null, errors };
  }
  return {
    values: { type, custom_name: customName.value, given_on: givenOn.value, next_due_on: nextDueOn.value },
    errors: null,
  };
}

export function vaccinationName({ type, custom_name }: Pick<Vaccination, "type" | "custom_name">): string {
  return custom_name ?? VACCINATION_TYPES[type].name;
}

/** Entries with the same key replace each other. */
function replacementKey({ dog_id, type, custom_name }: Vaccination): string {
  const typedName = custom_name?.trim().replace(/\s+/g, " ").toLowerCase() ?? null;
  return JSON.stringify([dog_id, type, typedName]);
}

/** Orders entries that replace each other: the one that counts comes last. */
export function compareRecency(a: Vaccination, b: Vaccination): number {
  return (
    compareStrings(a.given_on, b.given_on) ||
    // The API's UTC timestamps sort as text; Date would drop their microseconds.
    compareStrings(a.created_at, b.created_at) ||
    compareStrings(a.id, b.id)
  );
}

/** The entries that count: the most recent one for each dog and type. All others have been replaced. */
export function currentVaccinations(vaccinations: Vaccination[]): Vaccination[] {
  const current = new Map<string, Vaccination>();
  for (const vaccination of vaccinations) {
    const key = replacementKey(vaccination);
    const other = current.get(key);
    if (!other || compareRecency(vaccination, other) > 0) current.set(key, vaccination);
  }
  return [...current.values()];
}

/** `today` is the device's local date. Returns null when the date is too far ahead for a reminder. */
export function reminderStatus(dueOn: string, today: string): ReminderStatus | null {
  if (dueOn < today) return "overdue";
  return dueOn <= addDays(today, REMINDER_DAYS) ? "upcoming" : null;
}

function compareReminders(a: Reminder, b: Reminder): number {
  return (
    compareStrings(a.dueOn, b.dueOn) ||
    polish.compare(a.dog.name, b.dog.name) ||
    polish.compare(vaccinationName(a.vaccination), vaccinationName(b.vaccination)) ||
    compareStrings(a.vaccination.id, b.vaccination.id)
  );
}

/** Overdue and upcoming vaccinations of the given dogs, in display order. `today` is the device's local date. */
export function findReminders(dogs: Dog[], vaccinations: Vaccination[], today: string): Reminder[] {
  const dogsById = new Map(dogs.map((dog) => [dog.id, dog]));
  const reminders: Reminder[] = [];
  for (const vaccination of currentVaccinations(vaccinations)) {
    const dog = dogsById.get(vaccination.dog_id);
    const dueOn = vaccination.next_due_on;
    if (!dog || !dueOn) continue;
    const status = reminderStatus(dueOn, today);
    if (status) reminders.push({ dog, vaccination, dueOn, status });
  }
  return reminders.sort(compareReminders);
}
