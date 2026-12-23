// The browser's offer to install the app, caught by the early script in Layout.astro.

const CHANGE_EVENT = "pet-health:install-offer";
const CLOSED_KEY = "pet-health.install-card-closed";

function wasClosed(): boolean {
  try {
    return localStorage.getItem(CLOSED_KEY) !== null;
  } catch {
    return false;
  }
}

export function readInstallOffer(): BeforeInstallPromptEvent | null {
  return wasClosed() ? null : (window.installOffer ?? null);
}

/** The browser accepts each offer only once. It may make another one on a later page. */
export function dropInstallOffer() {
  window.installOffer = undefined;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Never offers again on this device: the app is installed, or the person does not want it. */
export function closeInstallOffer() {
  try {
    localStorage.setItem(CLOSED_KEY, "1");
  } catch {
    // Storage is unavailable, so the offer is gone only until the next page.
  }
  dropInstallOffer();
}

// Always, as the app can also be installed from the browser's menu while no card is on the screen. This module is loaded
// on the server too, where there is no window.
if (typeof window !== "undefined") window.addEventListener("appinstalled", closeInstallOffer);

export function subscribeToInstallOffer(onChange: () => void): () => void {
  const events = new AbortController();
  const { signal } = events;
  window.addEventListener("beforeinstallprompt", onChange, { signal });
  window.addEventListener(CHANGE_EVENT, onChange, { signal });
  return () => {
    events.abort();
  };
}
