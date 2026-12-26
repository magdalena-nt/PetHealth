import { formatDate } from "@/components/dogs/dates";
import { RemoveDialog } from "@/components/dogs/RemoveDialog";
import { removeVaccination } from "@/components/vaccinations/api";
import type { Dog } from "@/lib/dogs";
import { type Vaccination, vaccinationName } from "@/lib/vaccinations";

interface RemoveVaccinationDialogProps {
  dog: Dog;
  vaccination: Vaccination;
  isOffline: boolean;
  onRemoved: (vaccination: Vaccination) => void;
  onFailed: () => void;
  onSignedOut: () => void;
  onCancel: () => void;
}

export function RemoveVaccinationDialog({ dog, vaccination, onRemoved, ...dialog }: RemoveVaccinationDialogProps) {
  return (
    <RemoveDialog
      {...dialog}
      title={`Usunąć szczepienie „${vaccinationName(vaccination)}”?`}
      failedText="Nie udało się usunąć szczepienia. Spróbuj ponownie."
      offlineText="Brak połączenia. Szczepienie będzie można usunąć, gdy połączenie wróci."
      remove={() => removeVaccination(vaccination)}
      onRemoved={() => {
        onRemoved(vaccination);
      }}
    >
      Pies: {dog.name}. Data podania: {formatDate(vaccination.given_on)}. Wpis zniknie na zawsze. Tej operacji nie można
      cofnąć.
    </RemoveDialog>
  );
}
