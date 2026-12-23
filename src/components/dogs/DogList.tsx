import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Dog } from "@/lib/dogs";

const dateFormat = new Intl.DateTimeFormat("pl", { dateStyle: "long", timeZone: "UTC" });

const secondaryButton =
  "h-11 flex-1 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 aria-disabled:opacity-50";

/** Which button gets the focus back when the list replaces a closed form. */
export type ListFocus = { on: "add" } | { on: "edit"; dogId: string } | null;

interface DogListProps {
  dogs: Dog[];
  focus: ListFocus;
  /** The id of the text explaining why the dogs cannot be changed now, if so. */
  blockedBy: string | undefined;
  onAdd: () => void;
  onEdit: (dog: Dog) => void;
  onRemove: (dog: Dog) => void;
}

export function DogList({ dogs, focus, blockedBy, onAdd, onEdit, onRemove }: DogListProps) {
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
        <ul className="space-y-4">
          {dogs.map((dog) => (
            <li key={dog.id} className="rounded-2xl border border-white/10 bg-white/10 p-4">
              <h2 className="text-lg font-semibold wrap-anywhere">{dog.name}</h2>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-blue-100/70">Rasa</dt>
                <dd className="wrap-anywhere">{dog.breed ?? "nie podano"}</dd>
                <dt className="text-blue-100/70">Data urodzenia</dt>
                <dd>{dog.birth_date ? dateFormat.format(new Date(`${dog.birth_date}T00:00:00Z`)) : "nieznana"}</dd>
              </dl>
              <div className="mt-4 flex gap-3">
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
