import type { Page, Route } from "@playwright/test";
import {
  addButton,
  addVaccinationButton,
  currentEntries,
  deviceData,
  entries,
  expect,
  openDogs,
  openEditForm,
  openVaccinations,
  returnToApp,
  saveButton,
  test,
  unique,
} from "./fixtures";

const offlineBar = (page: Page) => page.getByText("Brak połączenia", { exact: true });

const failures: Record<string, Parameters<Route["fulfill"]>[0]> = {
  "a 503": { status: 503, json: { error: { code: "unavailable" } } },
  "an HTML page with status 200": { status: 200, contentType: "text/html", body: "<h1>Zaloguj się do Wi-Fi</h1>" },
  "a redirect": { status: 302, headers: { Location: "/auth/signin" } },
  "a 401 that is not from the app": { status: 401, contentType: "text/html", body: "<h1>Unauthorized</h1>" },
  "an answer without vaccinations": { status: 200, json: { account: { id: "unknown" }, dogs: [] } },
};

test("shows server changes made while disconnected", async ({ context, page, serverDogs }) => {
  const changed = await serverDogs.create({ name: unique("Burek") });
  const removed = await serverDogs.create({ name: unique("Azor") });
  await openDogs(page);
  await expect(entries(page, removed.name)).toHaveCount(1);

  await context.setOffline(true);
  await returnToApp(page);
  await expect(offlineBar(page)).toBeVisible();
  const added = await serverDogs.create({ name: unique("Luna") });
  await serverDogs.edit(changed, { breed: "Beagle" });
  await serverDogs.remove(removed.id);
  await expect(entries(page, removed.name)).toHaveCount(1);

  // The browser's "online" event starts the check.
  await context.setOffline(false);
  await expect(offlineBar(page)).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Połączenie wróciło");
  await expect(entries(page, changed.name)).toContainText("Beagle");
  await expect(entries(page, added.name)).toHaveCount(1);
  await expect(entries(page, removed.name)).toHaveCount(0);
  const saved = await deviceData(page);
  expect(saved).toContain(added.name);
  expect(saved).not.toContain(removed.name);
});

test("shows a dog's saved vaccinations while disconnected, blocks changes and catches up afterwards", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  const rabies = await serverVaccinations.create(dog, { given_on: "2025-03-10", next_due_on: "2026-03-10" });
  await openDogs(page);
  await context.setOffline(true);
  await returnToApp(page);
  await expect(offlineBar(page)).toBeVisible();

  await openVaccinations(page, dog.name);
  await expect(currentEntries(page)).toHaveCount(1);
  await expect(currentEntries(page)).toContainText("10 marca 2026");
  const editButton = page.getByRole("button", { name: "Edytuj: Wścieklizna, 10 marca 2025" });
  const removeButton = page.getByRole("button", { name: "Usuń: Wścieklizna, 10 marca 2025" });
  for (const button of [addVaccinationButton(page), editButton, removeButton]) {
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(/będą możliwe, gdy wróci połączenie/);
    await button.focus();
    await page.keyboard.press("Enter");
  }
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(page.getByRole("heading", { name: `Szczepienia: ${dog.name}` })).toBeVisible();

  await serverVaccinations.edit(rabies, { next_due_on: "2027-01-15" });
  await serverVaccinations.create(dog, { type: "lyme" });
  await context.setOffline(false);
  await expect(offlineBar(page)).toBeHidden();
  await expect(currentEntries(page)).toHaveCount(2);
  await expect(currentEntries(page).first()).toContainText("15 stycznia 2027");
  await expect(currentEntries(page).last()).toContainText("Borelioza");
  await expect(editButton).toBeEnabled();
});

test("removes a dog's vaccinations from the device together with the dog", async ({
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const removed = await serverDogs.create({ name: unique("Burek") });
  const kept = await serverDogs.create({ name: unique("Azor") });
  const removedVaccine = unique("Grypa");
  const keptVaccine = unique("Grypa");
  await serverVaccinations.create(removed, { type: "other", custom_name: removedVaccine });
  await serverVaccinations.create(kept, { type: "other", custom_name: keptVaccine });
  await openDogs(page);
  expect(await deviceData(page)).toContain(removedVaccine);

  // Only the confirmed removal may change the saved copy here, not the check that follows it.
  await page.route("**/api/dogs", (route) => route.abort());
  await page.getByRole("button", { name: `Usuń: ${removed.name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Usuń" }).click();
  await expect(entries(page, removed.name)).toHaveCount(0);
  const saved = await deviceData(page);
  expect(saved).not.toContain(removedVaccine);
  expect(saved).toContain(keptVaccine);
});

for (const [label, response] of Object.entries(failures)) {
  test(`keeps the saved dogs and blocks changes after ${label}`, async ({ page, serverDogs }) => {
    const { name } = await serverDogs.create({ name: unique("Burek") });
    await openDogs(page);
    const saved = await deviceData(page);
    expect(saved).toContain(name);

    await page.route("**/api/dogs", (route) => route.fulfill(response));
    await page.reload();
    await expect(offlineBar(page)).toBeVisible();
    await expect(entries(page, name)).toHaveCount(1);
    for (const button of [addButton(page), page.getByRole("button", { name: `Edytuj: ${name}` })]) {
      await expect(button).toBeDisabled();
      await expect(button).toHaveAccessibleDescription(/będą możliwe, gdy wróci połączenie/);
    }
    const removeButton = page.getByRole("button", { name: `Usuń: ${name}` });
    await expect(removeButton).toBeDisabled();
    await removeButton.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alertdialog")).toBeHidden();
    expect(await deviceData(page)).toBe(saved);

    await page.unroute("**/api/dogs");
    await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(offlineBar(page)).toBeHidden();
    await expect(addButton(page)).toBeEnabled();
  });
}

test("treats a timeout as a failed check, shows the data's age and retries by itself", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await page.clock.install({ time: new Date("2026-03-05T13:07:00Z") });
  await openDogs(page);
  const saved = await deviceData(page);

  let checks = 0;
  await page.route("**/api/dogs", () => {
    // Never answered.
    checks++;
  });
  await page.clock.setSystemTime(new Date("2026-03-06T09:00:00Z"));
  await page.reload();
  await expect(entries(page, name)).toHaveCount(1);
  await expect(addButton(page)).toBeDisabled();
  await expect.poll(() => checks).toBe(1);
  await page.clock.runFor(10_000);
  await expect(offlineBar(page)).toBeVisible();
  // In the device's time zone.
  await expect(page.getByRole("status")).toContainText("Dane z 5 marca 2026, godz. 14:07.");
  expect(await deviceData(page)).toBe(saved);

  await page.unroute("**/api/dogs");
  // The next check starts 30 seconds after the previous one did. Stop soon after, or its own timeout would pass too.
  await page.clock.runFor(22_000);
  await expect(offlineBar(page)).toBeHidden();
  await expect(addButton(page)).toBeEnabled();
});

test("keeps the retry button out of the status, and moves the focus when it disappears", async ({ page }) => {
  await openDogs(page);
  await page.route("**/api/dogs", (route) => route.abort());
  await returnToApp(page);
  await expect(offlineBar(page)).toBeVisible();
  await expect(page.getByRole("status").getByRole("button")).toHaveCount(0);

  await page.unroute("**/api/dogs");
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(offlineBar(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeFocused();
});

test("keeps typed values while disconnected, and saves them afterwards", async ({ context, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await openEditForm(page, name);
  await page.getByLabel("Rasa").fill("Beagle");
  await context.setOffline(true);
  // The failed save itself reveals that the connection is gone.
  await saveButton(page).click();
  await expect(offlineBar(page)).toBeVisible();
  await expect(saveButton(page)).toBeDisabled();
  await page.getByLabel("Rasa").press("Enter");
  await expect(page.getByLabel("Rasa")).toHaveValue("Beagle");

  await context.setOffline(false);
  await expect(saveButton(page)).toBeEnabled();
  await expect(page.getByLabel("Rasa")).toHaveValue("Beagle");
  await saveButton(page).click();
  await expect(entries(page, name)).toContainText("Beagle");
  await expect.poll(() => deviceData(page)).toContain("Beagle");
});

test("blocks a removal that is waiting for confirmation when the connection is lost", async ({
  context,
  page,
  serverDogs,
}) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await page.getByRole("button", { name: `Usuń: ${name}` }).click();
  await context.setOffline(true);
  await returnToApp(page);
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Brak połączenia");
  await expect(dialog.getByRole("button", { name: "Usuń" })).toBeDisabled();
});

test("clears the saved dogs when the app's API confirms that the session ended", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  expect(await deviceData(page)).toContain(name);
  await page.route("**/api/dogs", (route) =>
    route.fulfill({ status: 401, json: { error: { code: "unauthenticated" } } }),
  );
  await returnToApp(page);
  await expect(page).toHaveURL("/auth/signin");
  expect(await deviceData(page)).not.toContain(name);
});

test("ignores the response to a change once the dogs have been cleared", async ({ context, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await openEditForm(page, name);
  await page.getByLabel("Rasa").fill("Beagle");
  const { promise: held, resolve: respond } = Promise.withResolvers<undefined>();
  await page.route("**/api/dogs/*", async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response });
  });
  const answered = page.waitForResponse((response) => response.request().method() === "PATCH");
  await saveButton(page).click();
  await expect(page.getByRole("button", { name: "Zapisywanie…" })).toBeVisible();

  // Submitting a sign-in form in another tab clears the dogs; the check that follows gets no answer here.
  await page.route("**/api/dogs", (route) => route.abort());
  const other = await context.newPage();
  await other.route("**/api/auth/signin", (route) => route.fulfill({ status: 200, body: "" }));
  await other.goto("/auth/signin");
  // Enabled once React runs the form. Anything typed before that would be lost.
  await expect(other.getByRole("button", { name: "Zaloguj się" })).toBeEnabled();
  await other.getByLabel("E-mail").fill("someone@example.com");
  await other.getByLabel("Hasło", { exact: true }).fill("password");
  await other.getByRole("button", { name: "Zaloguj się" }).click();
  await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");

  respond(undefined);
  await answered;
  await expect(entries(page, name)).toHaveCount(0);
  expect(await deviceData(page)).not.toContain(name);
});

test("discards saved data it does not understand", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await page.route("**/api/dogs", (route) => route.abort());
  const saved = await page.evaluate(() => localStorage.getItem("pet-health.dogs") ?? "");
  expect(saved).toContain('"version":2,"generation"');

  const { vaccinations, ...withoutVaccinations } = JSON.parse(saved) as Record<string, unknown>;
  expect(vaccinations).toBeInstanceOf(Array);
  // The first one is what the version before vaccinations saved.
  const unusable = [
    JSON.stringify({ ...withoutVaccinations, version: 1 }),
    JSON.stringify(withoutVaccinations),
    saved.slice(0, -5),
  ];
  for (const text of unusable) {
    await page.evaluate((value) => {
      localStorage.setItem("pet-health.dogs", value);
    }, text);
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");
    expect(await deviceData(page)).not.toContain(name);
  }
});

test("ignores but keeps dogs saved by a newer build", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await page.route("**/api/dogs", (route) => route.abort());
  const newer = await page.evaluate(() => {
    const text = (localStorage.getItem("pet-health.dogs") ?? "").replace('"version":2,', '"version":3,');
    localStorage.setItem("pet-health.dogs", text);
    return text;
  });
  expect(newer).toContain('"version":3,');

  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");
  await expect(entries(page, name)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("pet-health.dogs"))).toBe(newer);
});

test("discards dogs that another tab saved just after they were cleared", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await page.route("**/api/dogs", (route) => route.abort());
  const savedDogs = () => page.evaluate(() => localStorage.getItem("pet-health.dogs"));

  // Unchanged, the saved copy survives a reload, so only the clear can explain its absence below.
  await page.reload();
  await expect(entries(page, name)).toHaveCount(1);
  expect(await savedDogs()).toContain(name);

  // The clear changed the generation, but the late write still carries the one from before it.
  await page.evaluate(() => {
    const generation = Number(localStorage.getItem("pet-health.generation"));
    localStorage.setItem("pet-health.generation", String(generation + 1));
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");
  await expect(entries(page, name)).toHaveCount(0);
  expect(await savedDogs()).toBeNull();
});

test("works online when nothing can be stored on the device", async ({ page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage is blocked", "SecurityError");
      },
    });
  });
  await openDogs(page);
  await openEditForm(page, name);
  await page.getByLabel("Rasa").fill("Beagle");
  await saveButton(page).click();
  await expect(entries(page, name)).toContainText("Beagle");

  await page.route("**/api/auth/signout", (route) => route.abort());
  await page.getByRole("button", { name: "Wyloguj się" }).click();
  await expect(page.getByRole("alert")).toContainText("Potrzebne jest do tego połączenie z internetem");
  await expect(entries(page, name)).toHaveCount(1);
});
