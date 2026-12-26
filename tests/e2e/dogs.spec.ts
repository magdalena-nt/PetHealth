import type { Page } from "@playwright/test";
import { addButton, entries, expect, openDogs, openEditForm, saveButton, test, unique } from "./fixtures";

const nameField = (page: Page) => page.getByLabel("Imię");
const breedField = (page: Page) => page.getByLabel("Rasa");
const birthDateField = (page: Page) => page.getByLabel("Data urodzenia");

const outage = { status: 503, contentType: "text/html", body: "<h1>Service unavailable</h1>" };

test("adds a dog with only a name", async ({ page }) => {
  const name = unique("Burek");
  await openDogs(page);
  await addButton(page).click();
  await nameField(page).fill(name);
  await saveButton(page).click();

  await expect(entries(page, name)).toContainText("nieznana");
  await openDogs(page);
  await expect(entries(page, name)).toHaveCount(1);
});

test("adds a dog with a full profile", async ({ page }) => {
  const name = unique("Burek");
  await openDogs(page);
  await addButton(page).click();
  await nameField(page).fill(name);
  await breedField(page).fill("Beagle");
  await birthDateField(page).fill("2020-02-29");
  await saveButton(page).click();

  await expect(entries(page, name)).toContainText("Beagle");
  await expect(entries(page, name)).toContainText("29 lutego 2020");
});

test("explains invalid values and saves nothing", async ({ page, serverDogs }) => {
  const breed = unique("Beagle");
  await openDogs(page);
  await addButton(page).click();
  await breedField(page).fill(breed);
  await birthDateField(page).fill("2999-01-01");
  await saveButton(page).click();

  await expect(page.getByText("Podaj imię psa.")).toBeVisible();
  await expect(page.getByText("Data urodzenia nie może być w przyszłości.")).toBeVisible();
  await expect(nameField(page)).toBeFocused();
  expect((await serverDogs.list()).filter((dog) => dog.breed === breed)).toHaveLength(0);
});

test("edits a dog", async ({ page, serverDogs }) => {
  const dog = await serverDogs.create({ name: unique("Burek"), birth_date: "2020-02-29" });
  const newName = unique("Azor");
  await openDogs(page);
  await openEditForm(page, dog.name);
  await expect(birthDateField(page)).toHaveValue("2020-02-29");
  await nameField(page).fill(newName);
  await breedField(page).fill("Beagle");
  await birthDateField(page).fill("");
  await saveButton(page).click();

  await expect(entries(page, newName)).toContainText("Beagle");
  await expect(entries(page, newName)).toContainText("nieznana");
  await expect(entries(page, dog.name)).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Edytuj: ${newName}` })).toBeFocused();
});

test("keeps the dog when a removal is cancelled", async ({ page, serverDogs }) => {
  const { id, name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  const removeButton = page.getByRole("button", { name: `Usuń: ${name}` });
  const dialog = page.getByRole("alertdialog");

  await removeButton.click();
  await expect(dialog).toContainText(name);
  await expect(dialog).toContainText("szczepienia tego psa znikną na zawsze");
  await expect(dialog).toContainText("nie można cofnąć");
  await dialog.getByRole("button", { name: "Anuluj" }).click();
  await expect(dialog).toBeHidden();
  await expect(removeButton).toBeFocused();

  await removeButton.press("Enter");
  await expect(dialog.getByRole("button", { name: "Anuluj" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(removeButton).toBeFocused();

  await expect(entries(page, name)).toHaveCount(1);
  expect((await serverDogs.list()).filter((dog) => dog.id === id)).toHaveLength(1);
});

test("removes a dog after confirmation", async ({ page, serverDogs }) => {
  const { id, name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await page.getByRole("button", { name: `Usuń: ${name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Usuń" }).click();

  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(entries(page, name)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeFocused();
  expect((await serverDogs.list()).filter((dog) => dog.id === id)).toHaveLength(0);
});

test("refuses the second of two clashing edits and loads the current values", async ({ context, page, serverDogs }) => {
  const { id, name } = await serverDogs.create({ name: unique("Burek"), breed: "Mieszaniec" });
  const second = await context.newPage();
  for (const tab of [page, second]) {
    await openDogs(tab);
    await openEditForm(tab, name);
  }
  const storedDog = async () => (await serverDogs.list()).find((dog) => dog.id === id);

  await breedField(page).fill("Beagle");
  await saveButton(page).click();
  await expect(entries(page, name)).toContainText("Beagle");

  const newName = unique("Azor");
  await nameField(second).fill(newName);
  await breedField(second).fill("Pudel");
  await saveButton(second).click();
  await expect(second.getByRole("alert")).toContainText("zmieniono w innym miejscu");
  await expect(nameField(second)).toHaveValue(name);
  await expect(breedField(second)).toHaveValue("Beagle");
  expect(await storedDog()).toMatchObject({ name, breed: "Beagle", version: 2 });

  // The form now holds the current version, so a reviewed change can be saved.
  await nameField(second).fill(newName);
  await saveButton(second).click();
  await expect(entries(second, newName)).toContainText("Beagle");
  expect(await storedDog()).toMatchObject({ name: newName, breed: "Beagle", version: 3 });
});

test("handles dogs that were removed elsewhere", async ({ page, serverDogs }) => {
  const edited = await serverDogs.create({ name: unique("Burek") });
  const removed = await serverDogs.create({ name: unique("Azor") });
  await openDogs(page);

  await openEditForm(page, edited.name);
  await serverDogs.remove(edited.id);
  await saveButton(page).click();
  await expect(page.getByRole("status")).toContainText("już nie istnieje");
  await expect(entries(page, edited.name)).toHaveCount(0);

  await page.getByRole("button", { name: `Usuń: ${removed.name}` }).click();
  await serverDogs.remove(removed.id);
  await page.getByRole("alertdialog").getByRole("button", { name: "Usuń" }).click();
  await expect(page.getByRole("status")).toContainText("Usunięto");
  await expect(entries(page, removed.name)).toHaveCount(0);
});

test("sorts dogs in Polish alphabetical order, then oldest-added first", async ({ page, serverDogs }) => {
  // The shared breed separates this test's dogs from any others of the account.
  const breed = unique("Kolejność");
  // Plain character order would put Łatka last.
  await serverDogs.create({ name: "Max", breed });
  await serverDogs.create({ name: "Łatka", breed });
  await serverDogs.create({ name: "Luna", breed, birth_date: "2021-05-01" });
  await serverDogs.create({ name: "Azor", breed });
  await serverDogs.create({ name: "Luna", breed, birth_date: "2019-05-01" });
  await serverDogs.create({ name: "Ada", breed });

  await openDogs(page);
  const dogs = entries(page, breed);
  await expect(dogs.getByRole("heading")).toHaveText(["Ada", "Azor", "Luna", "Luna", "Łatka", "Max"]);
  await expect(dogs.nth(2)).toContainText("1 maja 2021");
  await expect(dogs.nth(3)).toContainText("1 maja 2019");
});

test("adds one dog when a create is retried after a lost response", async ({ page, serverDogs }) => {
  const name = unique("Burek");
  const stored = async () => (await serverDogs.list()).filter((dog) => dog.name === name);
  await openDogs(page);
  await addButton(page).click();
  await nameField(page).fill(name);
  await breedField(page).fill("Beagle");
  await birthDateField(page).fill("2020-02-29");

  let isLost = false;
  await page.route("**/api/dogs", async (route) => {
    if (isLost || route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    isLost = true;
    // The server stores the dog, but the page never learns about it.
    await route.fetch();
    await route.abort("connectionreset");
  });
  await saveButton(page).click();
  await expect(page.getByRole("alert")).toContainText("Nie udało się zapisać");
  await expect(nameField(page)).toHaveValue(name);
  await expect(breedField(page)).toHaveValue("Beagle");
  await expect(birthDateField(page)).toHaveValue("2020-02-29");
  expect(await stored()).toHaveLength(1);

  const retried = page.waitForResponse((response) => response.request().method() === "POST");
  await saveButton(page).click();
  // 200 means that the server recognized the repeat; a new dog would be 201.
  expect((await retried).status()).toBe(200);
  await expect(entries(page, name)).toHaveCount(1);
  expect(await stored()).toHaveLength(1);
});

test("keeps typed values when an edit fails, and saves them on retry", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await openEditForm(page, name);
  await breedField(page).fill("Beagle");
  await birthDateField(page).fill("2020-02-29");

  await page.route("**/api/dogs/*", (route) => route.fulfill(outage));
  await saveButton(page).click();
  await expect(page.getByRole("alert")).toContainText("Nie udało się zapisać");
  await expect(nameField(page)).toHaveValue(name);
  await expect(breedField(page)).toHaveValue("Beagle");
  await expect(birthDateField(page)).toHaveValue("2020-02-29");

  await page.unroute("**/api/dogs/*");
  await saveButton(page).click();
  await expect(entries(page, name)).toContainText("Beagle");
});

test("offers a retry when the list cannot be loaded", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  // A captive portal answers with status 200 and its own page.
  await page.route("**/api/dogs", (route) => route.fulfill({ ...outage, status: 200 }));
  await page.goto("/dashboard");
  await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");

  await page.unroute("**/api/dogs");
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(entries(page, name)).toHaveCount(1);
});

test("offers adding the first dog when there are none", async ({ page }) => {
  await page.route("**/api/dogs", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as object;
    await route.fulfill({ response, json: { ...body, dogs: [] } });
  });
  await openDogs(page);
  await page.getByRole("button", { name: "Dodaj pierwszego psa" }).click();
  await expect(nameField(page)).toBeFocused();
});

test("sends no dog data or email in the page itself", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  const response = await page.request.get("/dashboard");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toContain("Twoje psy");
  expect(html).not.toContain(name);
  expect(html).not.toContain("@example.com");
});
