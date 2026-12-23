export const TIMEOUT_MS = 10_000;

/** A signal that aborts after the given time or together with `parent`. AbortSignal.any is too new for some phones. */
export function startTimeout(ms: number, parent?: AbortSignal): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  const timer = setTimeout(abort, ms);
  if (parent?.aborted) abort();
  parent?.addEventListener("abort", abort);
  return {
    signal: controller.signal,
    clear() {
      clearTimeout(timer);
      parent?.removeEventListener("abort", abort);
    },
  };
}
