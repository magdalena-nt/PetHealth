import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { removeDog } from "@/components/dogs/api";
import { PendingLabel } from "@/components/dogs/PendingLabel";
import { Button } from "@/components/ui/button";
import type { Dog } from "@/lib/dogs";

interface RemoveDogDialogProps {
  dog: Dog;
  isOffline: boolean;
  onRemoved: (dog: Dog) => void;
  onFailed: () => void;
  onSignedOut: () => void;
  onCancel: () => void;
}

export function RemoveDogDialog({ dog, isOffline, onRemoved, onFailed, onSignedOut, onCancel }: RemoveDogDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // A modal <dialog> traps the focus, starts on its first button and returns the focus to the opener when closed.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  async function handleRemove() {
    if (pending || isOffline) return;
    setError(null);
    setPending(true);
    const result = await removeDog(dog);
    if (result.kind === "signed_out") {
      onSignedOut();
      return;
    }
    setPending(false);
    if (result.kind === "failed") {
      setError("Nie udało się usunąć psa. Spróbuj ponownie.");
      // Finds out whether the connection is gone, which blocks further attempts until it returns.
      onFailed();
      return;
    }
    // Close first: until then the page behind the dialog cannot receive the focus.
    dialogRef.current?.close();
    onRemoved(dog);
  }

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby="remove-dog-title"
      aria-describedby="remove-dog-description"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/10 bg-[#0f1529] p-6 text-white backdrop:bg-black/70"
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClose={onCancel}
    >
      <h2 id="remove-dog-title" className="text-lg font-semibold wrap-anywhere">
        Usunąć profil psa {dog.name}?
      </h2>
      <p id="remove-dog-description" className="mt-2 mb-4 text-sm text-blue-100/80">
        Profil zniknie na zawsze. Tej operacji nie można cofnąć.
      </p>
      <ServerError message={error} />
      <p id="remove-dog-offline" role="status" className="mt-2 text-sm text-amber-100 empty:hidden">
        {isOffline && "Brak połączenia. Profil będzie można usunąć, gdy połączenie wróci."}
      </p>
      <div className="mt-4 flex gap-3">
        <Button
          type="button"
          aria-disabled={pending}
          className="h-11 flex-1 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 aria-disabled:opacity-50"
          onClick={() => {
            if (!pending) dialogRef.current?.close();
          }}
        >
          Anuluj
        </Button>
        <Button
          type="button"
          aria-disabled={pending || isOffline}
          aria-describedby={isOffline ? "remove-dog-offline" : undefined}
          className="h-11 flex-1 rounded-lg bg-red-700 text-white hover:bg-red-600 aria-disabled:opacity-50"
          onClick={handleRemove}
        >
          <PendingLabel pending={pending} pendingText="Usuwanie…" icon={<Trash2 />}>
            Usuń
          </PendingLabel>
        </Button>
      </div>
    </dialog>
  );
}
