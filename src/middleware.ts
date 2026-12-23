import { defineMiddleware } from "astro:middleware";
import { checkRequest } from "@/lib/auth-state";

const PROTECTED_ROUTES = ["/dashboard"];

export const onRequest = defineMiddleware(async (context, next) => {
  const { authState, user, supabase } = await checkRequest(context.request.headers, context.cookies);
  context.locals.authState = authState;
  context.locals.user = user;
  context.locals.supabase = supabase;

  if (!PROTECTED_ROUTES.some((route) => context.url.pathname.startsWith(route))) {
    const publicResponse = await next();
    // Pages depend on the sign-in, and one confirmed as signed out erases the dogs saved on the device. A stored copy
    // of it, opened later by the Back button, must not do that to someone who has signed in since.
    if (!publicResponse.headers.has("Cache-Control")) publicResponse.headers.set("Cache-Control", "no-store");
    return publicResponse;
  }

  let response: Response;
  if (authState === "anonymous") {
    response = context.redirect("/auth/signin");
  } else if (authState === "unavailable") {
    response = await next("/unavailable");
  } else {
    response = await next();
  }
  response.headers.set("Cache-Control", "no-store");
  return response;
});
