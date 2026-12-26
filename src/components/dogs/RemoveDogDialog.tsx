import { removeDog } from "@/components/dogs/api";
import { RemoveDialog } from "@/components/dogs/RemoveDialog";
import type { Dog } from "@/lib/dogs";

interface RemoveDogDialogProps {
  dog: Dog;
  isOffline: boolean;
  onRemoved: (dog: Dog) => void;
  onFailed: () => void;
  onSignedOut: () => void;
  onCancel: () => void;
}

export function RemoveDogDialog({ dog, onRemoved, ...dialog }: RemoveDogDialogProps) {
  return (
    <RemoveDialog
      {...dialog}
      title={`Usunąć profil psa ${dog.name}?`}
      failedText="Nie udało się usunąć psa. Spróbuj ponownie."
      offlineText="Brak połączenia. Profil będzie można usunąć, gdy połączenie wróci."
      remove={() => removeDog(dog)}
      onRemoved={() => {
        onRemoved(dog);
      }}
    >
      Profil i wszystkie zapisane szczepienia tego psa znikną na zawsze. Tej operacji nie można cofnąć.
    </RemoveDialog>
  );
}
