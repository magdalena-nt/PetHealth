import { useSyncExternalStore } from "react";
import { readPendingSignOut, subscribeToCache } from "@/lib/dog-cache";

/** "starting" until the browser takes over the page: until then nothing can hold the form back. */
export type SignOutGate = "starting" | "held" | "open";

function subscribe(onChange: () => void) {
  const unsubscribe = subscribeToCache(onChange);
  // A page restored by the Back button missed the changes made in the meantime.
  window.addEventListener("pageshow", onChange);
  return () => {
    unsubscribe();
    window.removeEventListener("pageshow", onChange);
  };
}

/** Holds a form that signs someone in until an earlier sign-out has reached the server. */
export function useSignOutGate(): SignOutGate {
  return useSyncExternalStore(
    subscribe,
    () => (readPendingSignOut() ? "held" : "open"),
    () => "starting",
  );
}
