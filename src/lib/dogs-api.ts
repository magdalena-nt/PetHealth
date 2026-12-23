import type { User } from "@supabase/supabase-js";
import type { APIContext, APIRoute } from "astro";
import { checkUser } from "@/lib/auth-state";
import type { Dog, DogFieldError, DogValues } from "@/lib/dogs";
import type { SupabaseServerClient } from "@/lib/supabase";

// Every column except owner_id, which clients never receive.
export const DOG_COLUMNS = "id, name, breed, birth_date, version, created_at, updated_at";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type RequestFieldErrors = Partial<Record<keyof DogValues | "id" | "version", DogFieldError>>;

interface DogRequest {
  context: APIContext;
  supabase: SupabaseServerClient;
  user: User;
}

interface DatabaseResult<T> {
  data: T;
  error: { code?: string; message: string } | null;
  status: number;
}

class DatabaseError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined,
  ) {
    super(message);
  }
}

export function json(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(status: number, code: string): Response {
  return json(status, { error: { code } });
}

export function invalid(fields: RequestFieldErrors): Response {
  return json(422, { error: { code: "invalid", fields } });
}

export function conflict(dog: Dog): Response {
  return json(409, { error: { code: "conflict" }, dog });
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/** Returns the data of a query, or throws for `dogRoute` to turn the failure into a response. */
export function unwrap<T>({ data, error, status }: DatabaseResult<T>): T {
  if (error) throw new DatabaseError(error.message, status, error.code);
  return data;
}

export async function findDog(supabase: SupabaseServerClient, id: string): Promise<Dog | null> {
  return unwrap(await supabase.from("dogs").select(DOG_COLUMNS).eq("id", id).maybeSingle());
}

export function hasJsonType(request: Request): boolean {
  return request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
}

/** Returns the body's fields, or null when the body is not JSON. */
export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  // Requiring this type also forces a cross-origin preflight, which these routes never approve.
  if (!hasJsonType(request)) return null;
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? { ...body } : {};
  } catch {
    return null;
  }
}

async function failFrom(error: unknown, supabase: SupabaseServerClient): Promise<Response> {
  if (error instanceof DatabaseError) {
    // Clients erase private data on a 401, so only the auth service may confirm that the session ended.
    if (error.status === 401 && (await checkUser(supabase)).authState === "anonymous") {
      return fail(401, "unauthenticated");
    }
    const refused = error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);
    if (!refused) return fail(503, "unavailable");
  }
  // eslint-disable-next-line no-console -- the response hides the cause, so leave a trace in the Worker logs
  console.error("Unexpected dog API error", error);
  return fail(500, "unexpected");
}

/** Wraps a handler so that it runs only for a confirmed sign-in and always answers with JSON. */
export function dogRoute(handler: (request: DogRequest) => Promise<Response>): APIRoute {
  return async (context) => {
    const { authState, supabase, user } = context.locals;
    if (authState === "anonymous") return fail(401, "unauthenticated");
    if (!supabase || !user) return fail(503, "unavailable");
    try {
      return await handler({ context, supabase, user });
    } catch (error) {
      return failFrom(error, supabase);
    }
  };
}
