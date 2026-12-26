// Shared by the app's JSON routes: sign-in, error and request handling.
import type { User } from "@supabase/supabase-js";
import type { APIContext, APIRoute } from "astro";
import { checkUser } from "@/lib/auth-state";
import type { SupabaseServerClient } from "@/lib/supabase";

export const UNIQUE_VIOLATION = "23505";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAX_INTEGER = 2 ** 31 - 1;

interface ApiRequest {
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

export function invalid(fields: Record<string, string | undefined>): Response {
  return json(422, { error: { code: "invalid", fields } });
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function isVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_INTEGER;
}

/** Returns the data of a query, or throws for `apiRoute` to turn the failure into a response. */
export function unwrap<T>({ data, error, status }: DatabaseResult<T>): T {
  if (error) throw new DatabaseError(error.message, status, error.code);
  return data;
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
  console.error("Unexpected API error", error);
  return fail(500, "unexpected");
}

/** Wraps a handler so that it runs only for a confirmed sign-in and always answers with JSON. */
export function apiRoute(handler: (request: ApiRequest) => Promise<Response>): APIRoute {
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
