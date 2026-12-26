import { UNIQUE_VIOLATION, apiRoute, fail, invalid, isUuid, json, readJsonBody, unwrap } from "@/lib/api";
import { compareDogs, latestServerDate, parseDog } from "@/lib/dogs";
import { DOG_COLUMNS, conflict, findDog } from "@/lib/dogs-api";
import type { Vaccination } from "@/lib/vaccinations";
import { VACCINATION_COLUMNS, toVaccination } from "@/lib/vaccinations-api";

export const prerender = false;

export const GET = apiRoute(async ({ supabase, user }) => {
  // One query, so that the two lists always match each other.
  const rows = unwrap(await supabase.from("dogs").select(`${DOG_COLUMNS}, vaccinations(${VACCINATION_COLUMNS})`));
  const vaccinations: Vaccination[] = [];
  const dogs = (rows ?? []).map(({ vaccinations: dogVaccinations, ...dog }) => {
    vaccinations.push(...dogVaccinations.map(toVaccination));
    return dog;
  });
  return json(200, { account: { id: user.id, email: user.email }, dogs: dogs.sort(compareDogs), vaccinations });
});

export const POST = apiRoute(async ({ context, supabase }) => {
  const body = await readJsonBody(context.request);
  if (!body) return fail(415, "not_json");

  const { id } = body;
  const { values, errors } = parseDog(body, latestServerDate());
  if (!isUuid(id)) return invalid({ ...errors, id: id === undefined ? "required" : "invalid" });
  if (errors) return invalid(errors);

  const created = await supabase
    .from("dogs")
    .insert({ id, ...values })
    .select(DOG_COLUMNS)
    .single();
  if (created.error?.code !== UNIQUE_VIOLATION) return json(201, { dog: unwrap(created) });

  // The id exists: either this is a repeat of a create whose response was lost, or the id is used for another dog.
  const existing = await findDog(supabase, id);
  if (!existing) return fail(409, "id_taken");
  const isRepeat =
    existing.name === values.name && existing.breed === values.breed && existing.birth_date === values.birth_date;
  return isRepeat ? json(200, { dog: existing }) : conflict(existing);
});
