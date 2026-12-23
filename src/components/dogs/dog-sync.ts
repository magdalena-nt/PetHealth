// Decides which dogs the island may show and whether they are current. Kept outside React because it reacts to other
// tabs, the connection and the page being hidden or restored, not to rendering.
import { goToSignIn, loadDogs } from "@/components/dogs/api";
import {
  type CacheChange,
  clearSavedDogs,
  readGeneration,
  readPendingSignOut,
  readSavedDogs,
  saveDogs,
  subscribeToCache,
} from "@/lib/dog-cache";
import { type Account, type Dog, compareDogs } from "@/lib/dogs";

const RETRY_MS = 30_000;

type Content =
  | { status: "loading" | "failed" | "signed_out" }
  | {
      status: "ready";
      account: Account;
      dogs: Dog[];
      refreshedAt: string;
      /** "checking" until the first answer. Changes are allowed only when "online". */
      connection: "checking" | "online" | "offline";
    };

export interface DogsState {
  content: Content;
  /** The generation of the device data this state belongs to. Everything typed or opened under another one is void. */
  generation: number;
  isRefreshing: boolean;
  /** The page is being left. If the browser keeps it in memory, it must not come back showing dogs unchecked. */
  isConcealed: boolean;
}

const INITIAL: DogsState = { content: { status: "loading" }, generation: 0, isRefreshing: false, isConcealed: false };

export class DogSync {
  readonly #accountId: string | undefined;
  readonly #listeners = new Set<() => void>();
  #state = INITIAL;
  #request: AbortController | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set once the account is gone and the browser is about to leave the page. */
  #isClosed = false;

  /** `accountId` is the account the server confirmed when it rendered the page, if it did. */
  constructor(accountId: string | undefined) {
    this.#accountId = accountId;
  }

  readonly getState = () => this.#state;
  readonly getServerState = () => INITIAL;

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  start(): () => void {
    const events = new AbortController();
    const { signal } = events;
    const unsubscribe = subscribeToCache(this.#handleCacheChange);
    window.addEventListener("online", this.refresh, { signal });
    window.addEventListener("pagehide", this.#conceal, { signal });
    window.addEventListener("pageshow", this.#handlePageShow, { signal });
    document.addEventListener("visibilitychange", this.#handleVisibility, { signal });
    this.#open();
    return () => {
      events.abort();
      unsubscribe();
      this.#stopRequests();
    };
  }

  /** Asks the server for the current list. Replaces a check still in flight, which may predate the latest change. */
  readonly refresh = () => {
    void this.#refresh();
  };

  /**
   * Applies a write the server confirmed. Returns false if the response came too late: since `generation`, which the
   * caller held when it sent the request, the account's data was cleared.
   */
  change(generation: number, change: (dogs: Dog[]) => Dog[]): boolean {
    const { content } = this.#state;
    if (!this.isCurrent(generation) || content.status !== "ready") return false;
    const apply = (dogs: Dog[]) => change(dogs).sort(compareDogs);
    this.#update({ content: { ...content, dogs: apply(content.dogs) } });
    // The saved copy may be newer than this tab's list, so change it rather than replace it.
    const saved = readSavedDogs();
    if (saved?.account.id === content.account.id) saveDogs(generation, { ...saved, dogs: apply(saved.dogs) });
    this.refresh();
    return true;
  }

  isCurrent(generation: number): boolean {
    return !this.#isClosed && generation === this.#state.generation && generation === readGeneration();
  }

  /** The API confirmed that the session ended. */
  readonly endSession = () => {
    clearSavedDogs();
    this.#close("loading");
    goToSignIn();
  };

  #update(change: Partial<DogsState>) {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  #stopRequests() {
    clearTimeout(this.#retryTimer);
    this.#request?.abort();
    this.#request = null;
  }

  #close(status: "loading" | "signed_out") {
    this.#isClosed = true;
    this.#stopRequests();
    this.#update({ content: { status }, isRefreshing: false });
  }

  #isSigningOut(pending = readPendingSignOut()): boolean {
    return pending !== null && (!this.#accountId || pending === this.#accountId);
  }

  /** Starts from what is stored on the device, as when the page is first opened. */
  #open() {
    this.#stopRequests();
    if (this.#isSigningOut()) {
      this.#close("signed_out");
      return;
    }
    this.#isClosed = false;
    let saved = readSavedDogs();
    if (saved && this.#accountId && saved.account.id !== this.#accountId) {
      clearSavedDogs();
      saved = null;
    }
    this.#update({
      content: saved
        ? { status: "ready", ...saved, dogs: saved.dogs.sort(compareDogs), connection: "checking" }
        : { status: "loading" },
      generation: readGeneration(),
      isConcealed: false,
    });
    this.refresh();
  }

  async #refresh() {
    if (this.#isClosed) return;
    this.#stopRequests();
    const request = new AbortController();
    this.#request = request;
    this.#retryTimer = setTimeout(this.refresh, RETRY_MS);
    const generation = readGeneration();
    this.#update({ isRefreshing: true });

    const result = await loadDogs(request.signal);
    if (request.signal.aborted) return;
    if (!this.isCurrent(generation)) {
      this.#open();
      return;
    }

    const { content } = this.#state;
    if (result.kind === "failed") {
      this.#update({
        isRefreshing: false,
        content: content.status === "ready" ? { ...content, connection: "offline" } : { status: "failed" },
      });
      return;
    }
    clearTimeout(this.#retryTimer);
    if (result.kind === "signed_out") {
      this.endSession();
      return;
    }

    const { account, dogs } = result;
    const expectedId = this.#accountId ?? (content.status === "ready" ? content.account.id : account.id);
    if (account.id !== expectedId) {
      // Another account signed in from another tab since this page was rendered.
      clearSavedDogs();
      this.#close("loading");
      window.location.reload();
      return;
    }
    const current = { account, dogs: dogs.sort(compareDogs), refreshedAt: new Date().toISOString() };
    saveDogs(generation, current);
    this.#update({ isRefreshing: false, content: { status: "ready", ...current, connection: "online" } });
  }

  readonly #handleCacheChange = (change: CacheChange) => {
    if (change.kind === "sign_out") {
      if (this.#isSigningOut(change.accountId)) this.#close("signed_out");
      return;
    }
    if (this.#isClosed) return;
    this.#stopRequests();
    this.#update({ content: { status: "loading" }, generation: readGeneration(), isRefreshing: false });
    // Someone may be signing in from the tab in front. A hidden tab must not bring the old account's dogs back meanwhile.
    if (document.visibilityState === "visible") this.refresh();
  };

  readonly #handleVisibility = () => {
    if (document.visibilityState === "visible") this.refresh();
  };

  readonly #conceal = () => {
    this.#update({ isConcealed: true });
  };

  readonly #handlePageShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    if (this.#isClosed || this.#isSigningOut() || !this.isCurrent(this.#state.generation)) {
      this.#open();
      return;
    }
    this.#update({ isConcealed: false });
    this.refresh();
  };
}
