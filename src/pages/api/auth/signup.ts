import type { APIRoute } from "astro";
import { getAppOrigin } from "@/lib/app-origin";
import { authErrorCode } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const email = form.get("email") as string;
  const password = form.get("password") as string;

  const appOrigin = getAppOrigin();
  if (!appOrigin) {
    return context.redirect("/auth/signup?error=not_configured");
  }

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect("/auth/signup?error=not_configured");
  }
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: new URL("/auth/confirm", appOrigin).toString() },
  });

  if (error) {
    return context.redirect(`/auth/signup?error=${encodeURIComponent(authErrorCode(error))}`);
  }

  return context.redirect("/auth/confirm-email");
};
