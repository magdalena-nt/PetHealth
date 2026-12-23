// The browser's side of signing out, run by the layout on every page. The device forgets the account at once; the server
// is told as soon as a connection allows.
import {
  clearSavedDogs,
  finishSignIn,
  finishSignOut,
  markSignOut,
  readGeneration,
  readPendingSignOut,
  readSavedDogs,
  subscribeToCache,
} from "@/lib/dog-cache";
import { TIMEOUT_MS, startTimeout } from "@/lib/request-timeout";

const RETRY_MS = 30_000;

/** Asks the server to end this account's session. True only if the server confirms that it is not active here. */
async function requestSignOut(accountId: string): Promise<boolean> {
  const timeout = startTimeout(TIMEOUT_MS);
  try {
    const response = await fetch("/api/auth/signout", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId }),
      signal: timeout.signal,
    });
    return response.status === 204;
  } catch {
    return false;
  } finally {
    timeout.clear();
  }
}

async function completePendingSignOut(): Promise<boolean> {
  const accountId = readPendingSignOut();
  if (!accountId) return true;
  if (!(await requestSignOut(accountId))) return false;
  finishSignOut(accountId);
  return true;
}

let running: Promise<boolean> | null = null;

/** Finishes a pending sign-out, if any. Returns false if it has to be tried again. */
function completeOnce(): Promise<boolean> {
  // One tab at a time: a second request could arrive after the same person has signed in again.
  running ??= (
    "locks" in navigator
      ? navigator.locks.request("pet-health.sign-out", completePendingSignOut)
      : completePendingSignOut()
  ).finally(() => {
    running = null;
  });
  return running;
}

/** Replaces the whole page, because any part of it may show dogs or account details. */
function showSignedOutScreen() {
  if (document.querySelector("[data-signed-out-screen]")) return;
  const template = document.querySelector<HTMLTemplateElement>("template[data-signed-out-template]");
  if (!template) return;
  document.title = "Wylogowano | Pet Health";
  document.body.replaceChildren(template.content.cloneNode(true));
  document.querySelector("[data-sign-out-retry]")?.addEventListener("click", () => {
    setScreenState("pending");
    void finish();
  });
  document.querySelector<HTMLElement>("[data-signed-out-screen] h1")?.focus();
}

function setScreenState(state: "pending" | "waiting") {
  for (const element of document.querySelectorAll<HTMLElement>("[data-sign-out-state]")) {
    element.hidden = element.dataset.signOutState !== state;
  }
}

let retryTimer: ReturnType<typeof setTimeout> | undefined;
/** An account that signs out here once the pending sign-out of another one is finished. */
let nextAccountId: string | null = null;

async function finish() {
  clearTimeout(retryTimer);
  let isFinished = await completeOnce();
  if (isFinished && nextAccountId) {
    const accountId = nextAccountId;
    nextAccountId = null;
    if (markSignOut(accountId)) isFinished = await completeOnce();
  }
  if (!isFinished) {
    setScreenState("waiting");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void finish(), RETRY_MS);
  } else if (document.querySelector("[data-signed-out-screen]")) {
    // Not a new history entry, so that Back does not lead to a screen that immediately leaves again.
    window.location.replace("/");
  }
}

async function signOut(accountId: string) {
  const error = document.querySelector<HTMLElement>("[data-sign-out-error]");
  if (error) error.hidden = true;

  const pending = readPendingSignOut();
  if (pending && pending !== accountId) {
    // This page is outdated: someone else has signed out here since. Replacing the marker would cancel their sign-out.
    nextAccountId = accountId;
    clearSavedDogs();
    showSignedOutScreen();
    await finish();
    return;
  }
  if (markSignOut(accountId)) {
    showSignedOutScreen();
    await finish();
    return;
  }
  // Without a stored marker nothing could finish the sign-out later, so it either succeeds now or does not happen.
  if (await requestSignOut(accountId)) {
    clearSavedDogs();
    window.location.replace("/");
  } else if (error) {
    error.hidden = false;
  }
}

/** Whether this page, as rendered by the server, belongs to the account that is signing out. */
function isAffectedBy(signingOut: string | null): boolean {
  if (!signingOut) return false;
  const { accountId, privatePage } = document.documentElement.dataset;
  return accountId ? accountId === signingOut : privatePage !== undefined;
}

export function startSignOutHandling() {
  const { accountId, signedOut } = document.documentElement.dataset;
  if (signedOut !== undefined) clearSavedDogs();
  if (accountId !== undefined || signedOut !== undefined) finishSignIn();
  const generation = readGeneration();

  function resume() {
    if (isAffectedBy(readPendingSignOut())) showSignedOutScreen();
    void finish();
  }

  document.addEventListener("submit", (event) => {
    if (!(event.target instanceof HTMLFormElement) || !event.target.matches("[data-sign-out]")) return;
    const signingOut = accountId ?? readSavedDogs()?.account.id;
    // Without a known account the form is sent as usual, which needs a connection.
    if (!signingOut) return;
    event.preventDefault();
    void signOut(signingOut);
  });

  subscribeToCache((change) => {
    if (change.kind === "sign_out" && isAffectedBy(change.accountId)) {
      showSignedOutScreen();
      void finish();
    }
  });
  window.addEventListener("online", resume);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resume();
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    // A page kept in memory missed what other pages did: it may still show the email of someone who has signed out.
    if (accountId && !readPendingSignOut() && readGeneration() !== generation) window.location.reload();
    else resume();
  });

  resume();
}
