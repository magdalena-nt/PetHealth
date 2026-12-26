import { json, unwrap } from "@/lib/api";
import type { SupabaseServerClient } from "@/lib/supabase";
import {
  type Vaccination,
  type VaccinationFieldError,
  type VaccinationValues,
  isVaccination,
} from "@/lib/vaccinations";

export const VACCINATION_COLUMNS =
  "id, dog_id, type, custom_name, given_on, next_due_on, version, created_at, updated_at";

export type RequestFieldErrors = Partial<
  Record<keyof VaccinationValues | "id" | "dog_id" | "version", VaccinationFieldError>
>;

/** The generated row type allows any text as the vaccination type, so check it instead of asserting it. */
export function toVaccination(row: unknown): Vaccination {
  if (!isVaccination(row)) throw new Error("The database returned a vaccination of an unexpected shape");
  return row;
}

export function conflict(vaccination: Vaccination): Response {
  return json(409, { error: { code: "conflict" }, vaccination });
}

export async function findVaccination(supabase: SupabaseServerClient, id: string): Promise<Vaccination | null> {
  const row = unwrap(await supabase.from("vaccinations").select(VACCINATION_COLUMNS).eq("id", id).maybeSingle());
  return row && toVaccination(row);
}
