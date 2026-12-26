import type { Locator, Page } from "@playwright/test";
import {
  addButton,
  addVaccinationButton,
  currentEntries,
  entries,
  expect,
  openDogs,
  openVaccinations,
  returnToApp,
  saveButton,
  test,
  unique,
} from "./fixtures";

// Expected dates are written out by hand: the app's own functions would repeat a wrong rule instead of revealing it.

const typeField = (page: Page) => page.getByLabel("Rodzaj szczepienia");
const customNameField = (page: Page) => page.getByLabel("Nazwa szczepionki");
const givenOnField = (page: Page) => page.getByLabel("Data podania");
const nextDateField = (page: Page) => page.getByLabel("Następna dawka");
const suggestionButton = (page: Page) => page.getByRole("button", { name: /^Ustaw sugerowaną datę/ });
const noReminderText = (page: Page) => page.getByText("nie będzie przypomnienia");
const olderSummary = (page: Page) => page.locator("summary", { hasText: "Starsze wpisy" });
const olderEntries = (page: Page) => page.getByRole("list", { name: "Starsze wpisy" }).getByRole("listitem");
const dialogOf = (page: Page) => page.getByRole("alertdialog");

const outage = { status: 503, contentType: "text/html", body: "<h1>Service unavailable</h1>" };

async function openDogVaccinations(page: Page, dogName: string) {
  await openDogs(page);
  await openVaccinations(page, dogName);
}

async function openAddForm(page: Page, dogName: string) {
  await openDogVaccinations(page, dogName);
  await addVaccinationButton(page).click();
  await expect(typeField(page)).toBeFocused();
}

/** `entry` names the vaccine and the given date, as in "Wścieklizna, 10 marca 2025". */
async function openVaccinationForm(page: Page, entry: string) {
  await page.getByRole("button", { name: `Edytuj: ${entry}` }).click();
  await expect(page.getByRole("heading", { name: /^Edytuj szczepienie/ })).toBeVisible();
}

async function removeVaccination(page: Page, entry: string) {
  await page.getByRole("button", { name: `Usuń: ${entry}` }).click();
  await dialogOf(page).getByRole("button", { name: "Usuń" }).click();
  await expect(dialogOf(page)).toBeHidden();
}

async function expectNames(list: Locator, names: string[]) {
  await expect(list.getByRole("heading")).toHaveText(names);
}

test("adds a vaccination with the suggested next date", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await expect(typeField(page)).toHaveValue("");
  await expect(customNameField(page)).toHaveCount(0);
  await expect(noReminderText(page)).toBeVisible();
  await typeField(page).selectOption("Wścieklizna");
  await expect(nextDateField(page)).toHaveValue("");
  await givenOnField(page).fill("2025-03-10");
  await expect(nextDateField(page)).toHaveValue("2026-03-10");
  await expect(noReminderText(page)).toHaveCount(0);
  await expect(suggestionButton(page)).toHaveCount(0);
  await saveButton(page).click();

  await expect(currentEntries(page)).toHaveCount(1);
  await expect(currentEntries(page)).toContainText("10 marca 2025");
  await expect(currentEntries(page)).toContainText("10 marca 2026");
  await expect(page.getByRole("status")).toContainText("Zapisano szczepienie: Wścieklizna.");
  await expect(page.getByRole("button", { name: "Edytuj: Wścieklizna, 10 marca 2025" })).toBeFocused();
  const stored = await serverVaccinations.list(dog);
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({
    type: "rabies",
    custom_name: null,
    given_on: "2025-03-10",
    next_due_on: "2026-03-10",
  });
});

test("suggests a date that follows the given date until the owner changes it", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await givenOnField(page).fill("2024-02-29");
  await expect(nextDateField(page)).toHaveValue("");
  await typeField(page).selectOption("Leptospiroza");
  await expect(nextDateField(page)).toHaveValue("2025-02-28");
  await givenOnField(page).fill("2024-05-10");
  await expect(nextDateField(page)).toHaveValue("2025-05-10");
  await givenOnField(page).fill("");
  await expect(nextDateField(page)).toHaveValue("");
  await givenOnField(page).fill("2024-05-10");

  await nextDateField(page).fill("2025-06-01");
  await expect(suggestionButton(page)).toHaveText("Ustaw sugerowaną datę: 10 maja 2025");
  await givenOnField(page).fill("2024-07-01");
  await typeField(page).selectOption("Borelioza");
  await expect(nextDateField(page)).toHaveValue("2025-06-01");
  await suggestionButton(page).click();
  await expect(nextDateField(page)).toHaveValue("2025-07-01");
  await expect(nextDateField(page)).toBeFocused();
  await expect(suggestionButton(page)).toHaveCount(0);

  await nextDateField(page).fill("2027-01-15");
  await saveButton(page).click();
  await expect(currentEntries(page)).toContainText("15 stycznia 2027");
  expect(await serverVaccinations.list(dog)).toMatchObject([
    { type: "lyme", given_on: "2024-07-01", next_due_on: "2027-01-15" },
  ]);
});

test("adds a vaccination without a next date", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Kaszel kenelowy");
  await givenOnField(page).fill("2025-03-10");
  await expect(nextDateField(page)).toHaveValue("2026-03-10");
  await nextDateField(page).fill("");
  await expect(noReminderText(page)).toBeVisible();
  // Clearing is a decision too, so a later change must not fill the date in again.
  await givenOnField(page).fill("2025-04-11");
  await expect(suggestionButton(page)).toHaveText("Ustaw sugerowaną datę: 11 kwietnia 2026");
  await expect(nextDateField(page)).toHaveValue("");
  await saveButton(page).click();

  await expect(currentEntries(page)).toContainText("bez kolejnej dawki");
  expect(await serverVaccinations.list(dog)).toMatchObject([{ given_on: "2025-04-11", next_due_on: null }]);
});

test("asks for a name only for other vaccines, and drops it when the type changes", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Inne");
  await givenOnField(page).fill("2025-03-10");
  await saveButton(page).click();
  await expect(page.getByText("Podaj nazwę szczepionki.")).toBeVisible();
  await expect(customNameField(page)).toBeFocused();
  await customNameField(page).fill("Grypa psów");
  await saveButton(page).click();
  await expectNames(currentEntries(page), ["Grypa psów"]);
  expect(await serverVaccinations.list(dog)).toMatchObject([{ type: "other", custom_name: "Grypa psów" }]);

  await openVaccinationForm(page, "Grypa psów, 10 marca 2025");
  await expect(customNameField(page)).toHaveValue("Grypa psów");
  await typeField(page).selectOption("Borelioza");
  await expect(customNameField(page)).toHaveCount(0);
  await saveButton(page).click();
  await expectNames(currentEntries(page), ["Borelioza"]);
  expect(await serverVaccinations.list(dog)).toMatchObject([{ type: "lyme", custom_name: null }]);
});

test("explains invalid values and saves nothing", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await saveButton(page).click();
  await expect(page.getByText("Wybierz rodzaj szczepienia.")).toBeVisible();
  await expect(page.getByText("Podaj datę podania.")).toBeVisible();
  await expect(typeField(page)).toBeFocused();

  await typeField(page).selectOption("Wścieklizna");
  await givenOnField(page).fill("2999-01-01");
  await expect(nextDateField(page)).toHaveValue("");
  await saveButton(page).click();
  await expect(page.getByText("Data podania nie może być w przyszłości.")).toBeVisible();

  await givenOnField(page).fill("2025-03-10");
  await nextDateField(page).fill("2025-03-10");
  await saveButton(page).click();
  await expect(page.getByText("Następna dawka musi być później niż data podania.")).toBeVisible();
  await expect(nextDateField(page)).toBeFocused();
  await nextDateField(page).fill("2035-03-11");
  await saveButton(page).click();
  await expect(page.getByText("Następna dawka może być najwyżej 10 lat po dacie podania.")).toBeVisible();

  // Erases only the first part, which leaves a partly typed date.
  await nextDateField(page).press("Backspace");
  await saveButton(page).click();
  await expect(page.getByText("Podaj prawidłową datę.")).toBeVisible();
  expect(await serverVaccinations.list(dog)).toHaveLength(0);

  await nextDateField(page).fill("2035-03-10");
  await saveButton(page).click();
  await expect(currentEntries(page)).toContainText("10 marca 2035");
});

test("shows the server's errors about the next date", async ({ page, serverDogs }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Wścieklizna");
  await givenOnField(page).fill("2025-03-10");
  const messages = {
    not_after_given: "Następna dawka musi być później niż data podania.",
    too_late: "Następna dawka może być najwyżej 10 lat po dacie podania.",
  };
  for (const [code, message] of Object.entries(messages)) {
    await page.route("**/api/vaccinations", (route) =>
      route.fulfill({ status: 422, json: { error: { code: "invalid", fields: { next_due_on: code } } } }),
    );
    await saveButton(page).click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(nextDateField(page)).toBeFocused();
    await page.unroute("**/api/vaccinations");
  }
});

test("keeps the next date of a stored entry when its given date changes", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10", next_due_on: "2026-03-10" });
  await openDogVaccinations(page, dog.name);
  await openVaccinationForm(page, "Wścieklizna, 10 marca 2025");
  await expect(typeField(page)).toHaveValue("rabies");
  await expect(givenOnField(page)).toHaveValue("2025-03-10");
  await expect(suggestionButton(page)).toHaveCount(0);

  await givenOnField(page).fill("2025-04-15");
  await expect(nextDateField(page)).toHaveValue("2026-03-10");
  await expect(suggestionButton(page)).toHaveText("Ustaw sugerowaną datę: 15 kwietnia 2026");
  await saveButton(page).click();
  await expect(currentEntries(page)).toContainText("15 kwietnia 2025");
  await expect(currentEntries(page)).toContainText("10 marca 2026");
  expect(await serverVaccinations.list(dog)).toMatchObject([{ given_on: "2025-04-15", next_due_on: "2026-03-10" }]);

  await openVaccinationForm(page, "Wścieklizna, 15 kwietnia 2025");
  await suggestionButton(page).click();
  await saveButton(page).click();
  await expect(currentEntries(page)).toContainText("15 kwietnia 2026");
});

test("keeps the vaccination when a removal is cancelled", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10" });
  await openDogVaccinations(page, dog.name);
  const removeButton = page.getByRole("button", { name: "Usuń: Wścieklizna, 10 marca 2025" });
  await removeButton.click();
  for (const text of ["Wścieklizna", "10 marca 2025", dog.name, "nie można cofnąć"]) {
    await expect(dialogOf(page)).toContainText(text);
  }
  await dialogOf(page).getByRole("button", { name: "Anuluj" }).click();
  await expect(dialogOf(page)).toBeHidden();
  await expect(removeButton).toBeFocused();
  await expect(currentEntries(page)).toHaveCount(1);
  expect(await serverVaccinations.list(dog)).toHaveLength(1);
});

test("removes a vaccination after confirmation", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10" });
  await openDogVaccinations(page, dog.name);
  await removeVaccination(page, "Wścieklizna, 10 marca 2025");
  await expect(page.getByRole("heading", { name: `Szczepienia: ${dog.name}` })).toBeFocused();
  await expect(page.getByRole("status")).toContainText("Usunięto szczepienie: Wścieklizna.");
  await expect(page.getByText("Ten pies nie ma tu jeszcze żadnego szczepienia.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dodaj pierwsze szczepienie" })).toBeVisible();
  expect(await serverVaccinations.list(dog)).toHaveLength(0);
});

test("orders entries by next date and says in words which are overdue", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { type: "core", next_due_on: null });
  await serverVaccinations.create(dog, { type: "lyme", next_due_on: "2026-03-05" });
  await serverVaccinations.create(dog, { type: "leptospirosis", next_due_on: "2027-01-01" });
  await serverVaccinations.create(dog, { type: "rabies", next_due_on: "2026-03-04" });
  // Another dog's entries must not appear.
  const other = await serverDogs.create({ name: unique("Azor") });
  await serverVaccinations.create(other, { type: "kennel_cough" });

  await page.clock.setFixedTime(new Date("2026-03-05T12:00:00Z"));
  await openDogVaccinations(page, dog.name);
  await expectNames(currentEntries(page), ["Wścieklizna", "Borelioza", "Leptospiroza", "Podstawowe (choroby zakaźne)"]);
  // The day itself is not overdue yet.
  await expect(currentEntries(page).filter({ hasText: "po terminie" })).toHaveCount(1);
  await expect(currentEntries(page).first()).toContainText("po terminie");
});

test("moves an entry to the older ones when a newer one replaces it, and back", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2024-03-10", next_due_on: "2025-03-10" });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Wścieklizna");
  await givenOnField(page).fill("2025-03-12");
  await saveButton(page).click();

  await expect(currentEntries(page)).toHaveCount(1);
  await expect(currentEntries(page)).toContainText("12 marca 2025");
  // Closed until opened.
  await expect(olderSummary(page)).toBeVisible();
  await expect(olderEntries(page)).toHaveCount(0);
  await olderSummary(page).click();
  await expect(olderEntries(page)).toHaveCount(1);
  await expect(olderEntries(page)).toContainText("10 marca 2024");
  await expect(olderEntries(page)).not.toContainText("po terminie");

  // Added last, but given first.
  await addVaccinationButton(page).click();
  await typeField(page).selectOption("Wścieklizna");
  await givenOnField(page).fill("2023-03-01");
  await saveButton(page).click();
  await expect(currentEntries(page)).toHaveCount(1);
  await expect(currentEntries(page)).toContainText("12 marca 2025");
  // Open this time, because the focus returns to the saved entry.
  await expect(page.getByRole("button", { name: "Edytuj: Wścieklizna, 1 marca 2023" })).toBeFocused();
  await expect(olderEntries(page)).toHaveCount(2);
  await expect(olderEntries(page).first()).toContainText("10 marca 2024");
  await expect(olderEntries(page).last()).toContainText("1 marca 2023");

  await removeVaccination(page, "Wścieklizna, 10 marca 2024");
  await removeVaccination(page, "Wścieklizna, 12 marca 2025");
  await expect(currentEntries(page)).toContainText("1 marca 2023");
  // The restored entry had the focus before. Moving to the other list, it must not take the focus again.
  await expect(page.getByRole("heading", { name: `Szczepienia: ${dog.name}` })).toBeFocused();
  await expect(olderSummary(page)).toHaveCount(0);
});

test("counts the entry added later when the given dates are equal", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  // Several, because random ids could put a single pair in the right order by chance.
  for (const next_due_on of ["2026-09-04", "2026-09-03", "2026-09-02", "2026-09-05", "2026-09-01"]) {
    await serverVaccinations.create(dog, { given_on: "2025-03-10", next_due_on });
  }
  await openDogVaccinations(page, dog.name);
  await expect(currentEntries(page)).toHaveCount(1);
  await expect(currentEntries(page)).toContainText("1 września 2026");
  await olderSummary(page).click();
  await expect(olderEntries(page)).toHaveCount(4);
  await expect(olderEntries(page).first()).toContainText("5 września 2026");
});

test("treats typed names that differ only in letter case or spaces as one vaccine", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { type: "other", custom_name: "Grypa psów", given_on: "2024-03-10" });
  await serverVaccinations.create(dog, { type: "other", custom_name: "Grypa kotów", given_on: "2024-03-10" });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Inne");
  await customNameField(page).fill("  GRYPA   PSÓW ");
  await givenOnField(page).fill("2025-03-10");
  await nextDateField(page).fill("2026-03-10");
  await saveButton(page).click();

  await expectNames(currentEntries(page), ["GRYPA PSÓW", "Grypa kotów"]);
  await olderSummary(page).click();
  await expectNames(olderEntries(page), ["Grypa psów"]);
});

test("adds one vaccination when a create is retried after a lost response", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Inne");
  await customNameField(page).fill("Grypa psów");
  await givenOnField(page).fill("2025-03-10");
  await nextDateField(page).fill("2026-05-20");

  let isLost = false;
  await page.route("**/api/vaccinations", async (route) => {
    if (isLost) {
      await route.continue();
      return;
    }
    isLost = true;
    // The server stores the entry, but the page never learns about it.
    await route.fetch();
    await route.abort("connectionreset");
  });
  await saveButton(page).click();
  await expect(page.getByRole("alert")).toContainText("Nie udało się zapisać");
  await expect(typeField(page)).toHaveValue("other");
  await expect(customNameField(page)).toHaveValue("Grypa psów");
  await expect(givenOnField(page)).toHaveValue("2025-03-10");
  await expect(nextDateField(page)).toHaveValue("2026-05-20");
  expect(await serverVaccinations.list(dog)).toHaveLength(1);

  const retried = page.waitForResponse((response) => response.request().method() === "POST");
  await saveButton(page).click();
  // 200 means that the server recognized the repeat; a new entry would be 201.
  expect((await retried).status()).toBe(200);
  await expect(currentEntries(page)).toHaveCount(1);
  await expect(olderSummary(page)).toHaveCount(0);
  expect(await serverVaccinations.list(dog)).toHaveLength(1);
});

test("keeps typed values when an edit fails, and saves them on retry", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10", next_due_on: "2026-03-10" });
  await openDogVaccinations(page, dog.name);
  await openVaccinationForm(page, "Wścieklizna, 10 marca 2025");
  await givenOnField(page).fill("2025-03-11");
  await nextDateField(page).fill("2026-05-20");

  await page.route("**/api/vaccinations/*", (route) => route.fulfill(outage));
  await saveButton(page).click();
  await expect(page.getByRole("alert")).toContainText("Nie udało się zapisać");
  await expect(givenOnField(page)).toHaveValue("2025-03-11");
  await expect(nextDateField(page)).toHaveValue("2026-05-20");

  await page.unroute("**/api/vaccinations/*");
  await saveButton(page).click();
  await expect(currentEntries(page)).toContainText("20 maja 2026");
  expect(await serverVaccinations.list(dog)).toMatchObject([{ given_on: "2025-03-11", next_due_on: "2026-05-20" }]);
});

test("refuses the second of two clashing edits and loads the current entry", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10", next_due_on: "2026-03-10" });
  const second = await context.newPage();
  for (const tab of [page, second]) {
    await openDogVaccinations(tab, dog.name);
    await openVaccinationForm(tab, "Wścieklizna, 10 marca 2025");
  }

  await nextDateField(page).fill("2026-04-01");
  await saveButton(page).click();
  await expect(currentEntries(page)).toContainText("1 kwietnia 2026");

  await typeField(second).selectOption("Borelioza");
  await nextDateField(second).fill("2026-08-01");
  await saveButton(second).click();
  await expect(second.getByRole("alert")).toContainText("zmieniono w innym miejscu");
  await expect(typeField(second)).toHaveValue("rabies");
  await expect(nextDateField(second)).toHaveValue("2026-04-01");
  expect(await serverVaccinations.list(dog)).toMatchObject([{ type: "rabies", next_due_on: "2026-04-01", version: 2 }]);

  // The form now holds the current version, so a reviewed change can be saved.
  await nextDateField(second).fill("2026-08-01");
  await saveButton(second).click();
  await expect(currentEntries(second)).toContainText("1 sierpnia 2026");
  expect(await serverVaccinations.list(dog)).toMatchObject([{ type: "rabies", next_due_on: "2026-08-01", version: 3 }]);
});

test("handles vaccinations that were removed elsewhere", async ({ page, serverDogs, serverVaccinations }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  const edited = await serverVaccinations.create(dog, { type: "rabies", given_on: "2025-03-10" });
  const removed = await serverVaccinations.create(dog, { type: "lyme", given_on: "2025-03-10" });
  await openDogVaccinations(page, dog.name);

  await openVaccinationForm(page, "Wścieklizna, 10 marca 2025");
  await serverVaccinations.remove(edited);
  await saveButton(page).click();
  await expect(page.getByRole("status")).toContainText("Szczepienie Wścieklizna już nie istnieje");
  await expectNames(currentEntries(page), ["Borelioza"]);
  await expect(addVaccinationButton(page)).toBeFocused();

  await page.getByRole("button", { name: "Usuń: Borelioza, 10 marca 2025" }).click();
  await serverVaccinations.remove(removed);
  await dialogOf(page).getByRole("button", { name: "Usuń" }).click();
  await expect(page.getByRole("status")).toContainText("Usunięto");
  await expect(currentEntries(page)).toHaveCount(0);
});

test("returns to the dogs when a save finds that the dog no longer exists", async ({ page, serverDogs }) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await openAddForm(page, dog.name);
  await typeField(page).selectOption("Wścieklizna");
  await givenOnField(page).fill("2025-03-10");
  await serverDogs.remove(dog.id);
  await saveButton(page).click();
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText(`Profil psa ${dog.name} już nie istnieje`);
  await expect(entries(page, dog.name)).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();
});

test("returns to the dogs when a refresh shows that the dog no longer exists", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10" });
  await openDogVaccinations(page, dog.name);
  // The refresh must close this too.
  await page.getByRole("button", { name: "Usuń: Wścieklizna, 10 marca 2025" }).click();
  await expect(dialogOf(page)).toBeVisible();
  await serverDogs.remove(dog.id);
  await returnToApp(page);
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeVisible();
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(`Profil psa ${dog.name} już nie istnieje`);
  await expect(entries(page, dog.name)).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();
});

test("moves the focus between the dogs, a dog's vaccinations and the form", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await openVaccinations(page, name);
  await expect(page.getByRole("heading", { name: `Szczepienia: ${name}` })).toBeFocused();
  await addVaccinationButton(page).press("Enter");
  await expect(page.getByRole("heading", { name: `Dodaj szczepienie: ${name}` })).toBeVisible();
  await expect(typeField(page)).toBeFocused();
  await page.getByRole("button", { name: "Anuluj" }).press("Enter");
  await expect(addVaccinationButton(page)).toBeFocused();
  await page.getByRole("button", { name: "Wróć do psów" }).press("Enter");
  await expect(page.getByRole("button", { name: `Szczepienia: ${name}` })).toBeFocused();
});
