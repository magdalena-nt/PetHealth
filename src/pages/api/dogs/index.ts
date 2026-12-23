import { compareDogs, latestServerBirthDate, parseDog } from "@/lib/dogs";
import {
  DOG_COLUMNS,
  conflict,
  dogRoute,
  fail,
  findDog,
  invalid,
  isUuid,
  json,
  readJsonBody,
  unwrap,
} from "@/lib/dogs-api";

export const prerender = false;

const UNIQUE_VIOLATION = "23505";

export const GET = dogRoute(async ({ supabase, user }) => {
  const dogs = unwrap(await supabase.from("dogs").select(DOG_COLUMNS));
  return json(200, { account: { id: user.id, email: user.email }, dogs: (dogs ?? []).sort(compareDogs) });
});

export const POST = dogRoute(async ({ context, supabase }) => {
  const body = await readJsonBody(context.request);
  if (!body) return fail(415, "not_json");

  const { id } = body;
  const { values, errors } = parseDog(body, latestServerBirthDate());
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
