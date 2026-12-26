const dateFormat = new Intl.DateTimeFormat("pl", { dateStyle: "long", timeZone: "UTC" });

/** Shows a YYYY-MM-DD date in Polish. */
export function formatDate(date: string): string {
  return dateFormat.format(new Date(`${date}T00:00:00Z`));
}

/** The device's local date, because just after midnight in Poland the UTC date is still yesterday. */
export function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

const relativeFormat = new Intl.RelativeTimeFormat("pl", { numeric: "auto" });
const DAY_MS = 24 * 60 * 60 * 1000;

/** Says how far a YYYY-MM-DD date is from another one, as in "dzisiaj" or "za 24 dni". */
export function formatDaysUntil(date: string, today: string): string {
  // Date.parse reads such dates as UTC, where every day has 24 hours.
  return relativeFormat.format((Date.parse(date) - Date.parse(today)) / DAY_MS, "day");
}
