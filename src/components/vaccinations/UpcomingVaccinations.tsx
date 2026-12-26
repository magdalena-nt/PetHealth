import { ChevronRight } from "lucide-react";
import { formatDate, formatDaysUntil, localToday } from "@/components/dogs/dates";
import { Button } from "@/components/ui/button";
import type { Dog } from "@/lib/dogs";
import { cn } from "@/lib/utils";
import { type Vaccination, findReminders, vaccinationName } from "@/lib/vaccinations";

interface UpcomingVaccinationsProps {
  dogs: Dog[];
  /** Of all the dogs together. */
  vaccinations: Vaccination[];
  onOpen: (dog: Dog) => void;
}

/** What is overdue or due soon. Not a live region, or each automatic check could make a screen reader repeat it. */
export function UpcomingVaccinations({ dogs, vaccinations, onOpen }: UpcomingVaccinationsProps) {
  if (dogs.length === 0) return null;

  const today = localToday();
  const reminders = findReminders(dogs, vaccinations, today);
  if (reminders.length === 0) {
    // Only about the dates that count: a replaced entry may have one within 30 days, and a dog without any may still
    // need a vaccination.
    return (
      <p className="mb-6 text-sm text-blue-100/80">
        Żadna z aktualnych dat szczepień nie przypada w ciągu najbliższych 30 dni.
      </p>
    );
  }

  return (
    <section aria-labelledby="upcoming-title" className="mb-6">
      <h2 id="upcoming-title" className="mb-3 text-lg font-semibold">
        Nadchodzące szczepienia
      </h2>
      <ul className="space-y-2">
        {reminders.map(({ dog, vaccination, dueOn, status }) => {
          const isOverdue = status === "overdue";
          return (
            <li key={vaccination.id}>
              {/* Never blocked: saved vaccinations are readable without a connection. */}
              <Button
                type="button"
                className={cn(
                  "h-auto min-h-11 w-full justify-between rounded-xl border p-3 text-left whitespace-normal text-white",
                  isOverdue
                    ? "border-red-400/40 bg-red-900/30 hover:bg-red-900/50"
                    : "border-amber-400/30 bg-amber-900/30 hover:bg-amber-900/50",
                )}
                onClick={() => {
                  onOpen(dog);
                }}
              >
                <span className="min-w-0 wrap-anywhere">
                  <span className="block text-base font-semibold">{dog.name}</span>
                  <span className="block">{vaccinationName(vaccination)}</span>
                  <span className="block font-normal">
                    {formatDate(dueOn)} –{" "}
                    <strong className={cn("font-semibold", isOverdue ? "text-red-300" : "text-amber-200")}>
                      {isOverdue ? "po terminie" : formatDaysUntil(dueOn, today)}
                    </strong>
                  </span>
                </span>
                <ChevronRight />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
