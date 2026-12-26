import type { Page } from "@playwright/test";
import type { Dog } from "../../src/lib/dogs";
import {
  addButton,
  addVaccinationButton,
  entries,
  expect,
  openDogs,
  openVaccinations,
  returnToApp,
  saveButton,
  test,
  unique,
} from "./fixtures";

// Expected dates and descriptions are written out by hand: the app's own functions would repeat a wrong rule instead of
// revealing it.

const section = (page: Page) => page.getByRole("region", { name: "Nadchodzące szczepienia" });
/** Reminders containing the text, in the order shown. */
const reminders = (page: Page, text: string) => section(page).getByRole("listitem").filter({ hasText: text });
const nothingDue = (page: Page) =>
  page.getByText("Żadna z aktualnych dat szczepień nie przypada w ciągu najbliższych 30 dni.");
const offlineBar = (page: Page) => page.getByText("Brak połączenia", { exact: true });
const backButton = (page: Page) => page.getByRole("button", { name: "Wróć do psów" });

/** Sets the device's date. The server keeps the real one. */
async function setDate(page: Page, date: string) {
  await page.clock.setFixedTime(new Date(`${date}T12:00:00Z`));
}

/** Hides the account's other dogs, which an interrupted run may have left with dates that are due. */
async function showOnly(page: Page, dogs: Dog[]) {
  const ids = dogs.map(({ id }) => id);
  await page.route("**/api/dogs", async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as { dogs: Dog[] };
    await route.fulfill({ response, json: { ...answer, dogs: answer.dogs.filter(({ id }) => ids.includes(id)) } });
  });
}

test("reminds from 30 days before the date, and says which dates are overdue", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  const given_on = "2026-02-10";
  await serverVaccinations.create(dog, { type: "rabies", given_on, next_due_on: "2027-03-25" });
  await serverVaccinations.create(dog, { type: "core", given_on, next_due_on: "2027-03-31" });
  await serverVaccinations.create(dog, { type: "leptospirosis", given_on, next_due_on: "2027-03-01" });
  await serverVaccinations.create(dog, { type: "kennel_cough", given_on, next_due_on: "2027-02-20" });
  await serverVaccinations.create(dog, { type: "lyme", given_on, next_due_on: "2027-04-01" });
  await serverVaccinations.create(dog, { type: "other", custom_name: "Grypa", given_on, next_due_on: "2027-05-20" });

  await setDate(page, "2027-03-01");
  await openDogs(page);
  await expect(reminders(page, dog.name)).toHaveText([
    /Kaszel kenelowy.*20 lutego 2027 – po terminie$/,
    /Leptospiroza.*1 marca 2027 – dzisiaj$/,
    /Wścieklizna.*25 marca 2027 – za 24 dni$/,
    /Podstawowe \(choroby zakaźne\).*31 marca 2027 – za 30 dni$/,
  ]);
  await expect(nothingDue(page)).toHaveCount(0);
  // A screen reader would repeat a live region after each automatic check.
  const liveRegions = page.locator("[aria-live], [role=status], [role=alert]");
  await expect(liveRegions.filter({ has: section(page) })).toHaveCount(0);
  await expect(section(page).locator(liveRegions)).toHaveCount(0);
  await expect(section(page)).not.toHaveAttribute("aria-live");
});

test("uses the device's local date just after midnight", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2026-03-01", next_due_on: "2027-03-01" });
  // Already 1 March in Warsaw, but still 28 February in UTC.
  await page.clock.setFixedTime(new Date("2027-02-28T23:30:00Z"));
  await openDogs(page);
  await expect(reminders(page, dog.name)).toHaveText([/Wścieklizna.*1 marca 2027 – dzisiaj$/]);
});

test("shows a reminder once its time comes, also while disconnected", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2026-05-20", next_due_on: "2027-05-20" });
  await setDate(page, "2027-04-19");
  await openDogs(page);
  await expect(entries(page, dog.name)).toHaveCount(1);
  await expect(reminders(page, dog.name)).toHaveCount(0);

  await context.setOffline(true);
  await setDate(page, "2027-04-20");
  await returnToApp(page);
  await expect(offlineBar(page)).toBeVisible();
  await expect(reminders(page, dog.name)).toHaveText([/Wścieklizna.*20 maja 2027 – za 30 dni$/]);
  await reminders(page, dog.name).getByRole("button").click();
  await expect(page.getByRole("heading", { name: `Szczepienia: ${dog.name}` })).toBeFocused();
  await backButton(page).click();

  await context.setOffline(false);
  await expect(offlineBar(page)).toBeHidden();
  await expect(reminders(page, dog.name)).toHaveCount(1);
});

test("orders reminders by date, then dog, then vaccine, and opens the chosen dog's vaccinations", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  // Shared by the names, so that they differ only in the first word.
  const suffix = unique("z");
  const zorro = await serverDogs.create({ name: `Zorro ${suffix}` });
  const latek = await serverDogs.create({ name: `Łatek ${suffix}` });
  const luna = await serverDogs.create({ name: `Luna ${suffix}` });
  const given_on = "2026-02-10";
  await serverVaccinations.create(zorro, { type: "rabies", given_on, next_due_on: "2027-03-10" });
  await serverVaccinations.create(latek, { type: "core", given_on, next_due_on: "2027-03-10" });
  await serverVaccinations.create(latek, { type: "lyme", given_on, next_due_on: "2027-03-10" });
  await serverVaccinations.create(luna, { type: "rabies", given_on, next_due_on: "2027-03-10" });
  await serverVaccinations.create(luna, { type: "core", given_on, next_due_on: "2027-03-20" });
  await serverVaccinations.create(zorro, { type: "lyme", given_on, next_due_on: "2027-02-20" });

  await setDate(page, "2027-03-01");
  await openDogs(page);
  // In Polish, Ł comes between L and M, not after Z.
  await expect(reminders(page, suffix)).toHaveText([
    /^Zorro.*Borelioza.*20 lutego 2027/,
    /^Luna.*Wścieklizna.*10 marca 2027/,
    /^Łatek.*Borelioza.*10 marca 2027/,
    /^Łatek.*Podstawowe.*10 marca 2027/,
    /^Zorro.*Wścieklizna.*10 marca 2027/,
    /^Luna.*Podstawowe.*20 marca 2027/,
  ]);

  await reminders(page, suffix).nth(2).getByRole("button").click();
  await expect(page.getByRole("heading", { name: `Szczepienia: ${latek.name}` })).toBeFocused();
  await backButton(page).click();
  await expect(page.getByRole("button", { name: `Szczepienia: ${latek.name}` })).toBeFocused();
});

test("drops an overdue reminder when a newer vaccination replaces it or its date is cleared", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2026-02-20", next_due_on: "2027-02-20" });
  await setDate(page, "2027-03-01");
  await showOnly(page, [dog]);
  await openDogs(page);
  const overdue = [/Wścieklizna.*20 lutego 2027 – po terminie$/];
  await expect(reminders(page, dog.name)).toHaveText(overdue);

  await reminders(page, dog.name).getByRole("button").click();
  await addVaccinationButton(page).click();
  await page.getByLabel("Rodzaj szczepienia").selectOption("Wścieklizna");
  await page.getByLabel("Data podania").fill("2026-06-01");
  await expect(page.getByLabel("Następna dawka")).toHaveValue("2027-06-01");
  await saveButton(page).click();
  await backButton(page).click();
  await expect(nothingDue(page)).toBeVisible();
  await expect(reminders(page, dog.name)).toHaveCount(0);

  // Without a next date, the newer entry still counts and must not bring the older one back.
  await openVaccinations(page, dog.name);
  await page.getByRole("button", { name: "Edytuj: Wścieklizna, 1 czerwca 2026" }).click();
  await page.getByLabel("Następna dawka").fill("");
  await saveButton(page).click();
  await backButton(page).click();
  await expect(nothingDue(page)).toBeVisible();

  await openVaccinations(page, dog.name);
  await page.getByRole("button", { name: "Usuń: Wścieklizna, 1 czerwca 2026" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Usuń" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await backButton(page).click();
  await expect(reminders(page, dog.name)).toHaveText(overdue);

  await reminders(page, dog.name).getByRole("button").click();
  await page.getByRole("button", { name: "Edytuj: Wścieklizna, 20 lutego 2026" }).click();
  await page.getByLabel("Następna dawka").fill("");
  await saveButton(page).click();
  await backButton(page).click();
  await expect(nothingDue(page)).toBeVisible();
  await expect(reminders(page, dog.name)).toHaveCount(0);
});

test("leads from a new dog to the reminder of its first vaccination", async ({ page }) => {
  const name = unique("Burek");
  await setDate(page, "2027-03-01");
  await openDogs(page);
  await addButton(page).click();
  await page.getByLabel("Imię").fill(name);
  await saveButton(page).click();
  await expect(entries(page, name)).toHaveCount(1);

  await openVaccinations(page, name);
  await addVaccinationButton(page).click();
  await page.getByLabel("Rodzaj szczepienia").selectOption("Wścieklizna");
  await page.getByLabel("Data podania").fill("2026-03-20");
  await expect(page.getByLabel("Następna dawka")).toHaveValue("2027-03-20");
  await saveButton(page).click();
  await backButton(page).click();
  await expect(reminders(page, name)).toHaveText([/Wścieklizna.*20 marca 2027 – za 19 dni$/]);
});

test("says nothing about dates without dogs, while loading or after a failure", async ({ page, serverDogs }) => {
  await serverDogs.create({ name: unique("Burek") });
  const expectNeither = async () => {
    await expect(section(page)).toHaveCount(0);
    await expect(nothingDue(page)).toHaveCount(0);
  };

  const { promise: held, resolve: fail } = Promise.withResolvers<undefined>();
  await page.route("**/api/dogs", async (route) => {
    await held;
    await route.abort();
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("status")).toContainText("Wczytywanie…");
  await expectNeither();
  fail(undefined);
  await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");
  await expectNeither();

  await page.unroute("**/api/dogs");
  await showOnly(page, []);
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.getByRole("button", { name: "Dodaj pierwszego psa" })).toBeEnabled();
  await expectNeither();
});
