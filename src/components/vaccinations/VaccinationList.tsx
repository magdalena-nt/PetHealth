import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { formatDate, localToday } from "@/components/dogs/dates";
import { Button } from "@/components/ui/button";
import { compareStrings, polish } from "@/lib/dogs";
import {
  type Vaccination,
  compareRecency,
  currentVaccinations,
  reminderStatus,
  vaccinationName,
} from "@/lib/vaccinations";

const secondaryButton =
  "h-11 flex-1 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 aria-disabled:opacity-50";

/** Which button gets the focus when the list replaces a closed form. Null when the dog's screen has just been opened. */
export type VaccinationListFocus = { on: "add" } | { on: "edit"; vaccinationId: string } | null;

interface EntryActions {
  focus: VaccinationListFocus;
  /** The id of the text explaining why the vaccinations cannot be changed now, if so. */
  blockedBy: string | undefined;
  onEdit: (vaccination: Vaccination) => void;
  onRemove: (vaccination: Vaccination) => void;
}

interface VaccinationListProps extends EntryActions {
  /** All entries of one dog. */
  vaccinations: Vaccination[];
  onAdd: () => void;
  onBack: () => void;
}

/** By next date; entries without one come last. */
function compareNextDates(a: Vaccination, b: Vaccination): number {
  if (a.next_due_on !== b.next_due_on) {
    if (a.next_due_on === null) return 1;
    if (b.next_due_on === null) return -1;
    return compareStrings(a.next_due_on, b.next_due_on);
  }
  return polish.compare(vaccinationName(a), vaccinationName(b)) || compareStrings(a.id, b.id);
}

function blockedProps(blockedBy: string | undefined) {
  // aria-disabled instead of disabled: a disabled button would drop the keyboard focus and could not explain itself.
  return { "aria-disabled": Boolean(blockedBy), "aria-describedby": blockedBy };
}

interface VaccinationEntryProps extends EntryActions {
  vaccination: Vaccination;
  /** A replaced entry's next date no longer matters, so it is never overdue. */
  isReplaced: boolean;
}

function VaccinationEntry({ vaccination, isReplaced, focus, blockedBy, onEdit, onRemove }: VaccinationEntryProps) {
  const name = vaccinationName(vaccination);
  const givenOn = formatDate(vaccination.given_on);
  const nextDate = vaccination.next_due_on;
  const isOverdue = !isReplaced && nextDate !== null && reminderStatus(nextDate, localToday()) === "overdue";
  const blocked = blockedProps(blockedBy);

  return (
    <li className="rounded-2xl border border-white/10 bg-white/10 p-4">
      <h2 className="text-lg font-semibold wrap-anywhere">{name}</h2>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-blue-100/70">Data podania</dt>
        <dd>{givenOn}</dd>
        <dt className="text-blue-100/70">Następna dawka</dt>
        <dd>
          {nextDate ? formatDate(nextDate) : "bez kolejnej dawki"}
          {isOverdue && <strong className="font-semibold text-red-300"> – po terminie</strong>}
        </dd>
      </dl>
      <div className="mt-4 flex gap-3">
        <Button
          type="button"
          className={secondaryButton}
          {...blocked}
          // The date tells apart entries of the same vaccine.
          aria-label={`Edytuj: ${name}, ${givenOn}`}
          data-opening-focus={focus?.on === "edit" && focus.vaccinationId === vaccination.id ? "" : undefined}
          onClick={() => {
            if (!blockedBy) onEdit(vaccination);
          }}
        >
          <Pencil />
          Edytuj
        </Button>
        <Button
          type="button"
          className={secondaryButton}
          {...blocked}
          aria-label={`Usuń: ${name}, ${givenOn}`}
          onClick={() => {
            if (!blockedBy) onRemove(vaccination);
          }}
        >
          <Trash2 />
          Usuń
        </Button>
      </div>
    </li>
  );
}

/** One dog's vaccinations: first the entries that count, then the ones they replaced. */
export function VaccinationList({ vaccinations, onAdd, onBack, ...actions }: VaccinationListProps) {
  const { focus, blockedBy } = actions;
  const current = currentVaccinations(vaccinations).sort(compareNextDates);
  const replaced = vaccinations
    .filter((vaccination) => !current.includes(vaccination))
    .sort((a, b) => compareRecency(b, a));
  const isEmpty = vaccinations.length === 0;
  // Otherwise the button that should get the focus would be hidden. Decided once, not to undo what the owner does later.
  const [startsOpen] = useState(() => focus?.on === "edit" && replaced.some(({ id }) => id === focus.vaccinationId));

  // Not autoFocus: an entry that moves between the two lists is rendered anew, and would take the focus each time.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>("[data-opening-focus]")?.focus();
  }, []);

  return (
    <div ref={rootRef} className="space-y-4">
      <Button
        type="button"
        className="h-11 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20"
        onClick={onBack}
      >
        <ArrowLeft />
        Wróć do psów
      </Button>
      {isEmpty ? (
        <p className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-blue-100/80">
          Ten pies nie ma tu jeszcze żadnego szczepienia.
        </p>
      ) : (
        <ul aria-label="Aktualne szczepienia" className="space-y-4">
          {current.map((vaccination) => (
            <VaccinationEntry key={vaccination.id} vaccination={vaccination} isReplaced={false} {...actions} />
          ))}
        </ul>
      )}
      <Button
        type="button"
        className="h-11 w-full rounded-lg bg-purple-600 text-white hover:bg-purple-500 aria-disabled:opacity-50"
        {...blockedProps(blockedBy)}
        data-opening-focus={focus?.on === "add" ? "" : undefined}
        onClick={() => {
          if (!blockedBy) onAdd();
        }}
      >
        <Plus />
        {isEmpty ? "Dodaj pierwsze szczepienie" : "Dodaj szczepienie"}
      </Button>
      {replaced.length > 0 && (
        <details open={startsOpen} className="group/replaced">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg font-semibold">
            <ChevronRight className="size-4 shrink-0 transition-transform group-open/replaced:rotate-90" />
            Starsze wpisy
          </summary>
          <ul aria-label="Starsze wpisy" className="mt-2 space-y-4">
            {replaced.map((vaccination) => (
              <VaccinationEntry key={vaccination.id} vaccination={vaccination} isReplaced {...actions} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
