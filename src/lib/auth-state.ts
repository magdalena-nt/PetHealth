import { isAuthApiError, isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import type { AstroCookies } from "astro";
import { createClient, type SupabaseServerClient } from "@/lib/supabase";

export type AuthState = "authenticated" | "anonymous" | "unavailable";

export type AuthCheck =
  { authState: "authenticated"; user: User } | { authState: "anonymous" | "unavailable"; user: null };

const UNAVAILABLE: AuthCheck = { authState: "unavailable", user: null };
const REJECTION_STATUSES = [400, 401, 403, 404];

// Rejections by the auth service carry an error code. A 4xx without one comes from something in front of it, such as a
// gateway refusing the API key, and says nothing about the session. Neither do 409 (concurrent refreshes) or 429.
function isSignedOut(error: unknown): boolean {
  if (isAuthSessionMissingError(error)) return true;
  return isAuthApiError(error) && Boolean(error.code) && REJECTION_STATUSES.includes(error.status);
}

export async function checkUser(supabase: SupabaseServerClient): Promise<AuthCheck> {
  try {
    const { data, error } = await supabase.auth.getUser();
    if (!error) return { authState: "authenticated", user: data.user };
    return isSignedOut(error) ? { authState: "anonymous", user: null } : UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

/** Checks the request's session without letting an outage delete its cookies. */
export async function checkRequest(
  requestHeaders: Headers,
  cookies: AstroCookies,
): Promise<AuthCheck & { supabase: SupabaseServerClient | null }> {
  const held: Parameters<AstroCookies["set"]>[] = [];
  let holding = true;

  let supabase: SupabaseServerClient | null;
  try {
    supabase = createClient(requestHeaders, {
      set(...cookie) {
        if (holding) held.push(cookie);
        else cookies.set(...cookie);
      },
    });
  } catch {
    supabase = null;
  }
  if (!supabase) return { ...UNAVAILABLE, supabase: null };

  const check = await checkUser(supabase);
  holding = false;

  // The auth library also deletes an expired session when its refresh is merely rate limited. After a failed check, drop
  // such a deletion, but keep the new tokens of a refresh that succeeded before the failure.
  const storesTokens = held.some(([, value]) => value !== "");
  if (check.authState !== "unavailable" || storesTokens) {
    for (const cookie of held) cookies.set(...cookie);
  }
  return { ...check, supabase };
}
