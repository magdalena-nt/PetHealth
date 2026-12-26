import { UNIQUE_VIOLATION, apiRoute, fail, invalid, isUuid, json, readJsonBody, unwrap } from "@/lib/api";
import { latestServerDate } from "@/lib/dogs";
import { findDog } from "@/lib/dogs-api";
import { parseVaccination } from "@/lib/vaccinations";
import {
  type RequestFieldErrors,
  VACCINATION_COLUMNS,
  conflict,
  findVaccination,
  toVaccination,
} from "@/lib/vaccinations-api";

export const prerender = false;

// The policy refuses a dog that is missing or not owned. The foreign key does if the dog is removed at the same moment.
const DOG_REFUSALS = ["42501", "23503"];

export const POST = apiRoute(async ({ context, supabase }) => {
  const body = await readJsonBody(context.request);
  if (!body) return fail(415, "not_json");

  const { id, dog_id: dogId } = body;
  const { values, errors } = parseVaccination(body, latestServerDate());
  const fields: RequestFieldErrors = { ...errors };
  if (!isUuid(id)) fields.id = id === undefined ? "required" : "invalid";
  if (!isUuid(dogId)) fields.dog_id = dogId === undefined ? "required" : "invalid";
  if (!values || !isUuid(id) || !isUuid(dogId)) return invalid(fields);

  const created = await supabase
    .from("vaccinations")
    .insert({ id, dog_id: dogId, ...values })
    .select(VACCINATION_COLUMNS)
    .single();
  const refusal = created.error?.code;
  // A missing column grant shares the policy's code, so only a dog that cannot be seen confirms the reason.
  if (refusal && DOG_REFUSALS.includes(refusal) && !(await findDog(supabase, dogId))) {
    return fail(404, "dog_not_found");
  }
  if (refusal !== UNIQUE_VIOLATION) return json(201, { vaccination: toVaccination(unwrap(created)) });

  // The id exists: either this is a repeat of a create whose response was lost, or the id is used for another entry.
  const existing = await findVaccination(supabase, id);
  if (!existing) return fail(409, "id_taken");
  const isRepeat =
    // Postgres returns UUIDs in lowercase, whatever the request used.
    existing.dog_id === dogId.toLowerCase() &&
    existing.type === values.type &&
    existing.custom_name === values.custom_name &&
    existing.given_on === values.given_on &&
    existing.next_due_on === values.next_due_on;
  return isRepeat ? json(200, { vaccination: existing }) : conflict(existing);
});
