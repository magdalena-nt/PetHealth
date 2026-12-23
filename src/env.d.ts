declare namespace App {
  interface Locals {
    /** "unavailable" means the sign-in could not be checked; never treat it as signed out. */
    authState: import("@/lib/auth-state").AuthState;
    user: import("@supabase/supabase-js").User | null;
    /** The client that checked the sign-in. Reuse it: the request's own cookies may hold an already refreshed token. */
    supabase: import("@/lib/supabase").SupabaseServerClient | null;
  }
}

/** Chromium's offer to install the app; not part of TypeScript's DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

interface Window {
  /** The latest unused offer, kept by the early script in Layout.astro. */
  installOffer?: BeforeInstallPromptEvent;
}
