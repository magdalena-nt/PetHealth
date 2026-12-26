// The browser's side of /api/vaccinations. Reading goes through /api/dogs, which returns both lists at once.
import {
  type Answer,
  FAILED,
  FIELD_ERRORS,
  type NoAnswer,
  type RemoveResult,
  hasError,
  isSignedOut,
  readFieldErrors,
  send,
  sendRemoval,
} from "@/components/dogs/api";
import {
  type Vaccination,
  type VaccinationFieldError,
  type VaccinationFieldErrors,
  type VaccinationValues,
  isVaccination,
} from "@/lib/vaccinations";

export type SaveVaccinationResult =
  | { kind: "saved" | "conflict"; vaccination: Vaccination }
  | { kind: "invalid"; errors: VaccinationFieldErrors }
  | { kind: "id_taken" | "not_found" | "dog_not_found" }
  | NoAnswer;

const FIELDS = ["type", "custom_name", "given_on", "next_due_on"] as const;
const VACCINATION_FIELD_ERRORS: VaccinationFieldError[] = [...FIELD_ERRORS, "not_after_given", "too_late"];

function readSaveResult(answer: Answer | null): SaveVaccinationResult {
  if (!answer) return FAILED;
  const { status, body } = answer;
  const { vaccination } = body;
  if (status === 200 || status === 201) return isVaccination(vaccination) ? { kind: "saved", vaccination } : FAILED;
  if (isSignedOut(answer)) return { kind: "signed_out" };
  if (hasError(answer, 409, "conflict") && isVaccination(vaccination)) return { kind: "conflict", vaccination };
  if (hasError(answer, 409, "id_taken")) return { kind: "id_taken" };
  if (hasError(answer, 404, "not_found")) return { kind: "not_found" };
  if (hasError(answer, 404, "dog_not_found")) return { kind: "dog_not_found" };
  if (hasError(answer, 422, "invalid")) {
    return { kind: "invalid", errors: readFieldErrors(answer, FIELDS, VACCINATION_FIELD_ERRORS) };
  }
  return FAILED;
}

/** Repeating a create with the same id returns the stored entry instead of adding another. */
export async function createVaccination(
  id: string,
  dogId: string,
  values: VaccinationValues,
): Promise<SaveVaccinationResult> {
  return readSaveResult(await send("POST", "/api/vaccinations", { body: { id, dog_id: dogId, ...values } }));
}

export async function updateVaccination(
  { id, version }: Vaccination,
  values: VaccinationValues,
): Promise<SaveVaccinationResult> {
  return readSaveResult(await send("PATCH", `/api/vaccinations/${id}`, { body: { version, ...values } }));
}

export function removeVaccination({ id }: Vaccination): Promise<RemoveResult> {
  return sendRemoval(`/api/vaccinations/${id}`);
}
