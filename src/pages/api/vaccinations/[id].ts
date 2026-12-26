import { apiRoute, fail, invalid, isUuid, isVersion, json, readJsonBody, unwrap } from "@/lib/api";
import { latestServerDate } from "@/lib/dogs";
import { parseVaccination } from "@/lib/vaccinations";
import {
  type RequestFieldErrors,
  VACCINATION_COLUMNS,
  conflict,
  findVaccination,
  toVaccination,
} from "@/lib/vaccinations-api";

export const prerender = false;

export const PATCH = apiRoute(async ({ context, supabase }) => {
  const body = await readJsonBody(context.request);
  if (!body) return fail(415, "not_json");
  const { id } = context.params;
  if (!isUuid(id)) return fail(404, "not_found");

  const { version } = body;
  const { values, errors } = parseVaccination(body, latestServerDate());
  const fields: RequestFieldErrors = { ...errors };
  // An edit replaces every field, so an omitted one must not silently erase the stored value.
  if (body.custom_name === undefined) fields.custom_name = "required";
  if (body.next_due_on === undefined) fields.next_due_on = "required";
  if (!isVersion(version)) fields.version = version === undefined ? "required" : "invalid";
  if (!values || !isVersion(version) || Object.keys(fields).length > 0) return invalid(fields);

  const updated = unwrap(
    await supabase
      .from("vaccinations")
      .update(values)
      .eq("id", id)
      .eq("version", version)
      .select(VACCINATION_COLUMNS)
      .maybeSingle(),
  );
  if (updated) return json(200, { vaccination: toVaccination(updated) });

  const current = await findVaccination(supabase, id);
  return current ? conflict(current) : fail(404, "not_found");
});

export const DELETE = apiRoute(async ({ context, supabase }) => {
  const { id } = context.params;
  if (!isUuid(id)) return fail(404, "not_found");

  const removed = unwrap(await supabase.from("vaccinations").delete().eq("id", id).select("id").maybeSingle());
  if (!removed) return fail(404, "not_found");
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
