// Shared by the forms that save a dog or a vaccination.

export const INVALID_TEXT = "Ten tekst zawiera niedozwolone znaki.";
export const INVALID_DATE = "Podaj prawidłową datę.";
export const TOO_EARLY = "Podaj datę nie wcześniejszą niż 1 stycznia 1980.";
export const SAVE_FAILED = "Nie udało się zapisać. Wpisane dane są nadal w formularzu — spróbuj ponownie.";

export function focusField(form: HTMLFormElement | null, field: string) {
  const control = form?.elements.namedItem(field);
  if (control instanceof HTMLElement) control.focus();
}

export function focusFirstInvalid<Field extends string>(
  form: HTMLFormElement,
  fields: readonly Field[],
  errors: Partial<Record<Field, string>>,
) {
  const field = fields.find((name) => errors[name]);
  if (field) focusField(form, field);
}

/** Whether a date is typed only partly. Its value is empty then, the same as when nothing is typed. */
export function hasPartialDate(form: HTMLFormElement, field: string): boolean {
  const input = form.elements.namedItem(field);
  return input instanceof HTMLInputElement && input.validity.badInput;
}
