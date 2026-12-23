import type { APIRoute } from "astro";
import { endSession } from "@/lib/auth-state";
import { fail, hasJsonType, readJsonBody } from "@/lib/dogs-api";

export const POST: APIRoute = async (context) => {
  const { authState, supabase, user } = context.locals;

  if (!hasJsonType(context.request)) {
    // Without scripts. If this fails, the session stays and the landing page still shows the account.
    if (supabase) await endSession(supabase);
    return context.redirect("/");
  }

  const body = await readJsonBody(context.request);
  if (!body) return fail(415, "not_json");
  const { accountId } = body;
  if (typeof accountId !== "string" || !accountId) return fail(422, "invalid");

  if (authState === "unavailable" || !supabase) return fail(503, "unavailable");
  // A sign-out can arrive late, after someone else has signed in here. It must not end their session.
  const isOtherAccount = user !== null && user.id !== accountId;
  // When nobody is signed in, this only removes leftover cookies, so its result does not matter.
  const isEnded = isOtherAccount || (await endSession(supabase)) || authState === "anonymous";
  if (!isEnded) return fail(503, "unavailable");
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
};
