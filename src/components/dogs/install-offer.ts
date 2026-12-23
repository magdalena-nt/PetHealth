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

export function subscribeToInstallOffer(onChange: () => void): () => void {
  const events = new AbortController();
  const { signal } = events;
  window.addEventListener("beforeinstallprompt", onChange, { signal });
  window.addEventListener(CHANGE_EVENT, onChange, { signal });
  window.addEventListener("appinstalled", closeInstallOffer, { signal });
  return () => {
    events.abort();
  };
}
