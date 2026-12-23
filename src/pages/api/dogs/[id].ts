import { latestServerBirthDate, parseDog } from "@/lib/dogs";
import {
  DOG_COLUMNS,
  type RequestFieldErrors,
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

const MAX_INTEGER = 2 ** 31 - 1;

function isVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_INTEGER;
}

export const PATCH = dogRoute(async ({ context, supabase }) => {
  const body = await readJsonBody(context.request);
  if (!body) return fail(415, "not_json");
  const { id } = context.params;
  if (!isUuid(id)) return fail(404, "not_found");

  const { version } = body;
  const { values, errors } = parseDog(body, latestServerBirthDate());
  const fields: RequestFieldErrors = { ...errors };
  // An edit replaces every field, so an omitted one must not silently erase the stored value.
  if (body.breed === undefined) fields.breed = "required";
  if (body.birth_date === undefined) fields.birth_date = "required";
  if (!isVersion(version)) fields.version = version === undefined ? "required" : "invalid";
  if (!values || !isVersion(version) || Object.keys(fields).length > 0) return invalid(fields);

  const updated = unwrap(
    await supabase.from("dogs").update(values).eq("id", id).eq("version", version).select(DOG_COLUMNS).maybeSingle(),
  );
  if (updated) return json(200, { dog: updated });

  const current = await findDog(supabase, id);
  return current ? conflict(current) : fail(404, "not_found");
});

export const DELETE = dogRoute(async ({ context, supabase }) => {
  const { id } = context.params;
  if (!isUuid(id)) return fail(404, "not_found");

  const removed = unwrap(await supabase.from("dogs").delete().eq("id", id).select("id").maybeSingle());
  if (!removed) return fail(404, "not_found");
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
