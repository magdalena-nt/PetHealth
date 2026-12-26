import React, { useState } from "react";
import { CalendarCheck, CalendarClock, Save, Syringe, Tag } from "lucide-react";
import { FormField } from "@/components/auth/FormField";
import { SelectField } from "@/components/auth/SelectField";
import { ServerError } from "@/components/auth/ServerError";
import { formatDate, localToday } from "@/components/dogs/dates";
import {
  INVALID_DATE,
  INVALID_TEXT,
  SAVE_FAILED,
  TOO_EARLY,
  focusField,
  focusFirstInvalid,
  hasPartialDate,
} from "@/components/dogs/form-helpers";
import { PendingLabel } from "@/components/dogs/PendingLabel";
import { Button } from "@/components/ui/button";
import { createVaccination, updateVaccination } from "@/components/vaccinations/api";
import { type Dog, EARLIEST_DATE, MAX_TEXT_LENGTH, parsePastDate } from "@/lib/dogs";
import {
  VACCINATION_TYPES,
  type Vaccination,
  type VaccinationFieldError,
  type VaccinationFieldErrors,
  type VaccinationValues,
  isVaccinationType,
  parseVaccination,
  suggestNextDate,
} from "@/lib/vaccinations";

const FIELDS = ["type", "custom_name", "given_on", "next_due_on"] as const;
type Field = (typeof FIELDS)[number];
type FormValues = Record<Field, string>;

const TYPE_OPTIONS = Object.entries(VACCINATION_TYPES).map(([value, { name }]) => ({ value, label: name }));

const errorTexts: Record<Field, Partial<Record<VaccinationFieldError, string>>> = {
  type: { required: "Wybierz rodzaj szczepienia." },
  custom_name: {
    required: "Podaj nazwę szczepionki.",
    too_long: `Nazwa może mieć najwyżej ${MAX_TEXT_LENGTH} znaków.`,
    invalid: INVALID_TEXT,
  },
  given_on: {
    required: "Podaj datę podania.",
    invalid: INVALID_DATE,
    too_early: TOO_EARLY,
    in_future: "Data podania nie może być w przyszłości.",
  },
  next_due_on: {
    invalid: INVALID_DATE,
    not_after_given: "Następna dawka musi być później niż data podania.",
    too_late: "Następna dawka może być najwyżej 10 lat po dacie podania.",
  },
};

/** The errors that a change of each field makes outdated. */
const OUTDATED_ERRORS: Record<Field, VaccinationFieldErrors> = {
  type: { type: undefined, custom_name: undefined, next_due_on: undefined },
  custom_name: { custom_name: undefined },
  given_on: { given_on: undefined, next_due_on: undefined },
  next_due_on: { next_due_on: undefined },
};

const CHANGED_ELSEWHERE =
  "To szczepienie zmieniono w innym miejscu. Wczytaliśmy aktualne dane — sprawdź je, a potem w razie potrzeby popraw i zapisz.";
const ALREADY_CREATED =
  "To szczepienie zostało już zapisane przy poprzedniej próbie. Wczytaliśmy zapisane dane — sprawdź je, a potem w razie potrzeby popraw i zapisz.";

const NO_REMINDER_ID = "no-reminder";

interface VaccinationFormProps {
  dog: Dog;
  /** The entry to edit, or null to add one. */
  vaccination: Vaccination | null;
  /** The id of the text explaining why nothing can be saved now, if so. The typed values stay. */
  blockedBy: string | undefined;
  onSaved: (vaccination: Vaccination) => void;
  /** The server's current version of the entry turned out to differ from the one in the list. */
  onChangedElsewhere: (vaccination: Vaccination) => void;
  onMissing: (vaccination: Vaccination) => void;
  onDogMissing: () => void;
  onFailed: () => void;
  onSignedOut: () => void;
  onCancel: (vaccination: Vaccination | null) => void;
}

function toFormValues(vaccination: Vaccination | null): FormValues {
  return {
    type: vaccination?.type ?? "",
    custom_name: vaccination?.custom_name ?? "",
    given_on: vaccination?.given_on ?? "",
    next_due_on: vaccination?.next_due_on ?? "",
  };
}

function hasValues(vaccination: Vaccination, values: VaccinationValues): boolean {
  return FIELDS.every((field) => vaccination[field] === values[field]);
}

/** Only for a given date that could be saved, so that a year still being typed suggests nothing. */
function suggestionFor({ type, given_on }: FormValues): string | null {
  const givenOn = parsePastDate(given_on, localToday()).value;
  return isVaccinationType(type) && givenOn ? suggestNextDate(type, givenOn) : null;
}

export function VaccinationForm({
  dog,
  vaccination,
  blockedBy,
  onSaved,
  onChangedElsewhere,
  onMissing,
  onDogMissing,
  onFailed,
  onSignedOut,
  onCancel,
}: VaccinationFormProps) {
  // The stored entry this form edits. A create whose id turns out to be stored already becomes an edit.
  const [stored, setStored] = useState(vaccination);
  // Kept until the create succeeds, so that a retry after a lost response cannot add a second entry.
  const [newId, setNewId] = useState<string>(() => crypto.randomUUID());
  const [values, setValues] = useState(() => toFormValues(vaccination));
  // Until the owner decides about the next date, it follows the suggestion. A stored one is already decided.
  const [isNextDateDecided, setIsNextDateDecided] = useState(vaccination !== null);
  const [errors, setErrors] = useState<VaccinationFieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const suggestion = suggestionFor(values);
  const hasOtherSuggestion = suggestion !== null && suggestion !== values.next_due_on;

  function change(field: Field, value: string) {
    const isDecided = isNextDateDecided || field === "next_due_on";
    setIsNextDateDecided(isDecided);
    setValues((previous) => {
      const next: FormValues = { ...previous, [field]: value };
      return isDecided ? next : { ...next, next_due_on: suggestionFor(next) ?? "" };
    });
    setErrors((previous) => ({ ...previous, ...OUTDATED_ERRORS[field] }));
  }

  function errorText(field: Field): string | undefined {
    const error = errors[field];
    return error && (errorTexts[field][error] ?? "Popraw to pole.");
  }

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || blockedBy) return;

    const form = event.currentTarget;
    // A name typed before switching to another type is no longer on the screen, and the server would refuse it.
    const customName = values.type === "other" ? values.custom_name : null;
    const parsed = parseVaccination({ ...values, custom_name: customName }, localToday());
    const found: VaccinationFieldErrors = { ...parsed.errors };
    // A partly typed date has an empty value, which would otherwise be saved as no next date.
    if (hasPartialDate(form, "given_on")) found.given_on = "invalid";
    if (hasPartialDate(form, "next_due_on")) found.next_due_on = "invalid";

    setErrors(found);
    setMessage(null);
    if (!parsed.values || found.given_on || found.next_due_on) {
      focusFirstInvalid(form, FIELDS, found);
      return;
    }

    setPending(true);
    const result = await (stored
      ? updateVaccination(stored, parsed.values)
      : createVaccination(newId, dog.id, parsed.values));
    if (result.kind === "signed_out") {
      onSignedOut();
      return;
    }
    setPending(false);

    // A conflict over the very values being saved is a repeat of an edit whose response was lost.
    if (result.kind === "saved" || (result.kind === "conflict" && hasValues(result.vaccination, parsed.values))) {
      onSaved(result.vaccination);
    } else if (result.kind === "conflict") {
      setMessage(stored ? CHANGED_ELSEWHERE : ALREADY_CREATED);
      setStored(result.vaccination);
      setValues(toFormValues(result.vaccination));
      setIsNextDateDecided(true);
      onChangedElsewhere(result.vaccination);
    } else if (result.kind === "not_found" && stored) {
      onMissing(stored);
    } else if (result.kind === "dog_not_found") {
      onDogMissing();
    } else if (result.kind === "invalid" && Object.keys(result.errors).length > 0) {
      setErrors(result.errors);
      focusFirstInvalid(form, FIELDS, result.errors);
    } else {
      // The id belongs to an entry this account cannot see, so no earlier attempt of this form stored one.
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
      <SelectField
        id="type"
        label="Rodzaj szczepienia"
        placeholder="Wybierz z listy"
        options={TYPE_OPTIONS}
        value={values.type}
        onChange={(value) => {
          change("type", value);
        }}
        error={errorText("type")}
        icon={<Syringe className="size-4" />}
        autoFocus
      />
      {values.type === "other" && (
        <FormField
          id="custom_name"
          label="Nazwa szczepionki"
          value={values.custom_name}
          onChange={(value) => {
            change("custom_name", value);
          }}
          error={errorText("custom_name")}
          icon={<Tag className="size-4" />}
        />
      )}
      <FormField
        id="given_on"
        type="date"
        label="Data podania"
        value={values.given_on}
        onChange={(value) => {
          change("given_on", value);
        }}
        min={EARLIEST_DATE}
        max={localToday()}
        error={errorText("given_on")}
        icon={<CalendarCheck className="size-4" />}
      />
      <div>
        <FormField
          id="next_due_on"
          type="date"
          label="Następna dawka (opcjonalnie)"
          value={values.next_due_on}
          onChange={(value) => {
            change("next_due_on", value);
          }}
          min={values.given_on || undefined}
          // Without a limit the browser lets the year grow to six digits.
          max="9999-12-31"
          error={errorText("next_due_on")}
          describedBy={values.next_due_on ? undefined : NO_REMINDER_ID}
          icon={<CalendarClock className="size-4" />}
        />
        {!values.next_due_on && (
          <p id={NO_REMINDER_ID} className="mt-1 text-xs text-blue-100/80">
            Bez daty następnej dawki nie będzie przypomnienia.
          </p>
        )}
        {hasOtherSuggestion && (
          <Button
            type="button"
            className="mt-2 h-auto min-h-11 w-full rounded-lg border border-white/20 bg-white/10 whitespace-normal text-white hover:bg-white/20"
            onClick={(event) => {
              change("next_due_on", suggestion);
              // This button disappears, so the focus needs a new place.
              focusField(event.currentTarget.form, "next_due_on");
            }}
          >
            Ustaw sugerowaną datę: {formatDate(suggestion)}
          </Button>
        )}
      </div>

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
