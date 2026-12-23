import React, { useState } from "react";
import { Cake, Dog as DogIcon, PawPrint, Save } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { ServerError } from "@/components/auth/ServerError";
import { createDog, updateDog } from "@/components/dogs/api";
import { PendingLabel } from "@/components/dogs/PendingLabel";
import { Button } from "@/components/ui/button";
import {
  type Dog,
  type DogFieldError,
  type DogFieldErrors,
  type DogValues,
  EARLIEST_BIRTH_DATE,
  MAX_TEXT_LENGTH,
  parseDog,
} from "@/lib/dogs";

const FIELDS = ["name", "breed", "birth_date"] as const;

const INVALID_TEXT = "Ten tekst zawiera niedozwolone znaki.";
const INVALID_DATE = "Podaj prawidłową datę.";

const errorTexts: Record<keyof DogValues, Partial<Record<DogFieldError, string>>> = {
  name: {
    required: "Podaj imię psa.",
    too_long: `Imię może mieć najwyżej ${MAX_TEXT_LENGTH} znaków.`,
    invalid: INVALID_TEXT,
  },
  breed: { too_long: `Rasa może mieć najwyżej ${MAX_TEXT_LENGTH} znaków.`, invalid: INVALID_TEXT },
  birth_date: {
    invalid: INVALID_DATE,
    too_early: "Podaj datę nie wcześniejszą niż 1 stycznia 1980.",
    in_future: "Data urodzenia nie może być w przyszłości.",
  },
};

const SAVE_FAILED = "Nie udało się zapisać. Wpisane dane są nadal w formularzu — spróbuj ponownie.";
const CHANGED_ELSEWHERE =
  "Ten profil zmieniono w innym miejscu. Wczytaliśmy aktualne dane — sprawdź je, a potem w razie potrzeby popraw i zapisz.";
const ALREADY_CREATED =
  "Ten pies został już zapisany przy poprzedniej próbie. Wczytaliśmy zapisane dane — sprawdź je, a potem w razie potrzeby popraw i zapisz.";

type FormValues = Record<keyof DogValues, string>;

interface DogFormProps {
  /** The dog to edit, or null to add one. */
  dog: Dog | null;
  /** The id of the text explaining why nothing can be saved now, if so. The typed values stay. */
  blockedBy: string | undefined;
  onSaved: (dog: Dog) => void;
  /** The server's current version of the dog turned out to differ from the one in the list. */
  onChangedElsewhere: (dog: Dog) => void;
  onMissing: (dog: Dog) => void;
  onFailed: () => void;
  onSignedOut: () => void;
  onCancel: (dog: Dog | null) => void;
}

function toFormValues(dog: Dog | null): FormValues {
  return { name: dog?.name ?? "", breed: dog?.breed ?? "", birth_date: dog?.birth_date ?? "" };
}

/** The device's local date, because just after midnight in Poland the UTC date is still yesterday. */
function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function hasValues(dog: Dog, values: DogValues): boolean {
  return FIELDS.every((field) => dog[field] === values[field]);
}

function focusFirstInvalid(form: HTMLFormElement, errors: DogFieldErrors) {
  const field = FIELDS.find((name) => errors[name]);
  const input = field && form.elements.namedItem(field);
  if (input instanceof HTMLInputElement) input.focus();
}

export function DogForm({
  dog,
  blockedBy,
  onSaved,
  onChangedElsewhere,
  onMissing,
  onFailed,
  onSignedOut,
  onCancel,
}: DogFormProps) {
  // The stored dog this form edits. A create whose id turns out to be stored already becomes an edit.
  const [stored, setStored] = useState(dog);
  // Kept until the create succeeds, so that a retry after a lost response cannot add a second dog.
  const [newId, setNewId] = useState<string>(() => crypto.randomUUID());
  const [values, setValues] = useState(() => toFormValues(dog));
  const [errors, setErrors] = useState<DogFieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function change(field: keyof DogValues, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  function errorText(field: keyof DogValues): string | undefined {
    const error = errors[field];
    return error && (errorTexts[field][error] ?? "Popraw to pole.");
  }

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blockedBy) return;

    const form = event.currentTarget;
    const parsed = parseDog(values, localToday());
    const found: DogFieldErrors = { ...parsed.errors };
    // A partly typed date has an empty value, which would otherwise be saved as an unknown date.
    const dateInput = form.elements.namedItem("birth_date");
    if (dateInput instanceof HTMLInputElement && dateInput.validity.badInput) found.birth_date = "invalid";

    setErrors(found);
    setMessage(null);
    if (!parsed.values || found.birth_date) {
      focusFirstInvalid(form, found);
      return;
    }

    setPending(true);
    const result = await (stored ? updateDog(stored, parsed.values) : createDog(newId, parsed.values));
    if (result.kind === "signed_out") {
      onSignedOut();
      return;
    }
    setPending(false);

    // A conflict over the very values being saved is a repeat of an edit whose response was lost.
    if (result.kind === "saved" || (result.kind === "conflict" && hasValues(result.dog, parsed.values))) {
      onSaved(result.dog);
    } else if (result.kind === "conflict") {
      setMessage(stored ? CHANGED_ELSEWHERE : ALREADY_CREATED);
      setStored(result.dog);
      setValues(toFormValues(result.dog));
      onChangedElsewhere(result.dog);
    } else if (result.kind === "not_found" && stored) {
      onMissing(stored);
    } else if (result.kind === "invalid" && Object.keys(result.errors).length > 0) {
      setErrors(result.errors);
      focusFirstInvalid(form, result.errors);
    } else {
      // The id belongs to a dog this account cannot see, so no earlier attempt of this form stored one.
      if (result.kind === "id_taken") setNewId(crypto.randomUUID());
      setMessage(SAVE_FAILED);
      // Finds out whether the connection is gone, which blocks further attempts until it returns.
      if (result.kind === "failed") onFailed();
    }
  }

  return (
    <form
      className="space-y-4 rounded-2xl border border-white/10 bg-white/10 p-4 sm:p-6"
      onSubmit={handleSubmit}
      noValidate
    >
      <FormField
        id="name"
        label="Imię"
        value={values.name}
        onChange={(value) => {
          change("name", value);
        }}
        error={errorText("name")}
        icon={<PawPrint className="size-4" />}
        autoFocus
      />
      <FormField
        id="breed"
        label="Rasa (opcjonalnie)"
        value={values.breed}
        onChange={(value) => {
          change("breed", value);
        }}
        error={errorText("breed")}
        icon={<DogIcon className="size-4" />}
      />
      <FormField
        id="birth_date"
        type="date"
        label="Data urodzenia (opcjonalnie)"
        value={values.birth_date}
        onChange={(value) => {
          change("birth_date", value);
        }}
        min={EARLIEST_BIRTH_DATE}
        max={localToday()}
        error={errorText("birth_date")}
        icon={<Cake className="size-4" />}
      />

      <ServerError message={message} />

      {/* aria-disabled instead of disabled: a disabled button would drop the keyboard focus. */}
      <div className="flex gap-3">
        <Button
          type="button"
          aria-disabled={pending}
          className="h-11 flex-1 rounded-lg border border-white/20 bg-white/10 text-white hover:bg-white/20 aria-disabled:opacity-50"
          onClick={() => {
            if (!pending) onCancel(stored);
          }}
        >
          Anuluj
        </Button>
        <Button
          type="submit"
          aria-disabled={pending || Boolean(blockedBy)}
          aria-describedby={blockedBy}
          className="h-11 flex-1 rounded-lg bg-purple-600 text-white hover:bg-purple-500 aria-disabled:opacity-50"
        >
          <PendingLabel pending={pending} pendingText="Zapisywanie…" icon={<Save />}>
            Zapisz
          </PendingLabel>
        </Button>
      </div>
    </form>
  );
}
