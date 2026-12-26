import { Pencil, Plus, Syringe, Trash2 } from "lucide-react";
import { formatDate } from "@/components/dogs/dates";
import { Button } from "@/components/ui/button";
import type { Dog } from "@/lib/dogs";
import { cn } from "@/lib/utils";

const secondaryButton =
  "h-11 flex-1 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 aria-disabled:opacity-50";

/** Which button gets the focus back when the list replaces another view. */
export type ListFocus = { on: "add" } | { on: "edit" | "vaccinations"; dogId: string } | null;

interface DogListProps {
  dogs: Dog[];
  focus: ListFocus;
  /** The id of the text explaining why the dogs cannot be changed now, if so. */
  blockedBy: string | undefined;
  onAdd: () => void;
  onOpenVaccinations: (dog: Dog) => void;
  onEdit: (dog: Dog) => void;
  onRemove: (dog: Dog) => void;
}

export function DogList({ dogs, focus, blockedBy, onAdd, onOpenVaccinations, onEdit, onRemove }: DogListProps) {
  const isEmpty = dogs.length === 0;
  // aria-disabled instead of disabled: a disabled button would drop the keyboard focus and could not explain itself.
  const blocked = { "aria-disabled": Boolean(blockedBy), "aria-describedby": blockedBy };

  return (
    <div className="space-y-4">
      {isEmpty ? (
        <p className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-blue-100/80">
          Nie masz tu jeszcze żadnego psa.
        </p>
      ) : (
        <ul aria-label="Twoje psy" className="space-y-4">
          {dogs.map((dog) => (
            <li key={dog.id} className="rounded-2xl border border-white/10 bg-white/10 p-4">
              <h2 className="text-lg font-semibold wrap-anywhere">{dog.name}</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-blue-100/70">Rasa</dt>
                <dd className="wrap-anywhere">{dog.breed ?? "nie podano"}</dd>
                <dt className="text-blue-100/70">Data urodzenia</dt>
                <dd>{dog.birth_date ? formatDate(dog.birth_date) : "nieznana"}</dd>
              </dl>
              {/* Never blocked: saved vaccinations are readable without a connection. */}
              <Button
                type="button"
                className={cn(secondaryButton, "mt-4 w-full")}
                aria-label={`Szczepienia: ${dog.name}`}
                autoFocus={focus?.on === "vaccinations" && focus.dogId === dog.id}
                onClick={() => {
                  onOpenVaccinations(dog);
                }}
              >
                <Syringe />
                Szczepienia
              </Button>
              <div className="mt-3 flex gap-3">
                <Button
                  type="button"
                  className={secondaryButton}
                  {...blocked}
                  aria-label={`Edytuj: ${dog.name}`}
                  autoFocus={focus?.on === "edit" && focus.dogId === dog.id}
                  onClick={() => {
                    if (!blockedBy) onEdit(dog);
                  }}
                >
                  <Pencil />
                  Edytuj
                </Button>
                <Button
                  type="button"
                  className={secondaryButton}
                  {...blocked}
                  aria-label={`Usuń: ${dog.name}`}
                  onClick={() => {
                    if (!blockedBy) onRemove(dog);
                  }}
                >
                  <Trash2 />
                  Usuń
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        className="h-11 w-full rounded-lg bg-purple-600 text-white hover:bg-purple-500 aria-disabled:opacity-50"
        {...blocked}
        autoFocus={focus?.on === "add"}
        onClick={() => {
          if (!blockedBy) onAdd();
        }}
      >
        <Plus />
        {isEmpty ? "Dodaj pierwszego psa" : "Dodaj psa"}
      </Button>
    </div>
  );
}
