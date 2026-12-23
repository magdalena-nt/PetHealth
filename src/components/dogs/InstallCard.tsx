import { useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import {
  closeInstallOffer,
  dropInstallOffer,
  readInstallOffer,
  subscribeToInstallOffer,
} from "@/components/dogs/install-offer";
import { Button } from "@/components/ui/button";

interface InstallCardProps {
  /** The card and its focused button are gone, so the focus needs a new place. */
  onClosed: () => void;
}

export function InstallCard({ onClosed }: InstallCardProps) {
  const offer = useSyncExternalStore(subscribeToInstallOffer, readInstallOffer, () => null);
  if (!offer) return null;

  return (
    <section aria-labelledby="install-title" className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4">
      <h2 id="install-title" className="font-semibold">
        Zainstaluj Pet Health
      </h2>
      <p className="mt-1 text-sm text-blue-100/80">
        Otwieraj aplikację prosto z ekranu głównego, także bez połączenia z internetem.
      </p>
      <div className="mt-4 flex gap-3">
        <Button
          type="button"
          className="h-11 flex-1 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20"
          onClick={() => {
            closeInstallOffer();
            onClosed();
          }}
        >
          Nie, dziękuję
        </Button>
        <Button
          type="button"
          className="h-11 flex-1 rounded-lg bg-purple-600 text-white hover:bg-purple-500"
          onClick={() => {
            // Whatever the answer, this offer is used up. If it is accepted, "appinstalled" follows.
            offer.prompt().catch(() => undefined);
            dropInstallOffer();
            onClosed();
          }}
        >
          <Download />
          Zainstaluj
        </Button>
      </div>
    </section>
  );
}
