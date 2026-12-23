import type { BrowserContext, BrowserContextOptions } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { PASSWORD, signOutEmailOf } from "./accounts";
import { APP_URL, requireLocalServices } from "./environment";

export type StorageState = Exclude<BrowserContextOptions["storageState"], string | undefined>;

export function toStorageState(cookies: Map<string, string>): StorageState {
  return {
    cookies: Array.from(cookies, ([name, value]) => ({
      name,
      value,
      domain: new URL(APP_URL).hostname,
      path: "/",
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: "Lax",
    })),
    origins: [],
  };
}

/** Returns the cookies of a signed-in account: refreshed from the given ones if possible, otherwise by signing in. */
export async function openSession(email: string, cookies = new Map<string, string>()): Promise<Map<string, string>> {
  const { url, key } = requireLocalServices();
  // The app's own library writes the cookies, so they have exactly the format the app reads.
  const { auth } = createServerClient(url, key, {
    cookies: {
      getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
      setAll(changes) {
        for (const { name, value } of changes) {
          if (value) cookies.set(name, value);
          else cookies.delete(name);
        }
      },
    },
  });

  const isRestored = cookies.size > 0 && !(await auth.refreshSession()).error;
  if (!isRestored) {
    const credentials = { email, password: PASSWORD };
    let { error } = await auth.signInWithPassword(credentials);
    if (error?.code === "invalid_credentials") ({ error } = await auth.signUp(credentials));
    if (error) throw new Error(`Could not sign in ${email}: ${error.message}`);
  }
  if (cookies.size === 0) throw new Error(`${email} has no session; local email confirmation must be off.`);
  return cookies;
}

/** Signs in to an account that only the calling test uses, so that ending all its sessions disturbs nobody. */
export async function useOwnAccount(context: BrowserContext, name: string): Promise<string> {
  const email = signOutEmailOf(name);
  await context.clearCookies();
  await context.addCookies(toStorageState(await openSession(email)).cookies);
  return email;
}
