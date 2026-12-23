import { CloudOff, RefreshCw } from "lucide-react";
import { PendingLabel } from "@/components/dogs/PendingLabel";
import { Button } from "@/components/ui/button";

const dayFormat = new Intl.DateTimeFormat("pl", { dateStyle: "long" });
const timeFormat = new Intl.DateTimeFormat("pl", { timeStyle: "short" });

/** The offline bar's text, for the status region. */
export function OfflineNotice({ refreshedAt }: { refreshedAt: string }) {
  const date = new Date(refreshedAt);

  return (
    <>
      <p className="flex items-center gap-2 font-semibold">
        <CloudOff className="size-4 shrink-0" />
        Brak połączenia
      </p>
      <p className="mt-1">
        Dane z{" "}
        <time dateTime={refreshedAt}>
          {dayFormat.format(date)}, godz. {timeFormat.format(date)}
        </time>
        . Dodawanie, edycja i usuwanie będą możliwe, gdy wróci połączenie.
      </p>
    </>
  );
}

interface OfflineRetryProps {
  isRefreshing: boolean;
  onRetry: () => void;
}

/** Kept outside the status region, or each automatic check would make a screen reader repeat the whole bar. */
export function OfflineRetry({ isRefreshing, onRetry }: OfflineRetryProps) {
  return (
    <Button
      type="button"
      aria-disabled={isRefreshing}
      className="mt-3 h-11 w-full rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 aria-disabled:opacity-50"
      onClick={() => {
        if (!isRefreshing) onRetry();
      }}
    >
      <PendingLabel pending={isRefreshing} pendingText="Sprawdzanie…" icon={<RefreshCw />}>
        Spróbuj ponownie
      </PendingLabel>
    </Button>
  );
}
