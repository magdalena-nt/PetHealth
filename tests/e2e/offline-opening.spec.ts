import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { emailOf } from "./accounts";
import { AppServer } from "./app-server";
import {
  addButton,
  addVaccinationButton,
  currentEntries,
  deviceData,
  entries,
  expect,
  openVaccinations,
  test as base,
  unique,
} from "./fixtures";
import { useOwnAccount } from "./session";

const test = base.extend<{ app: AppServer }>({
  app: async ({}, use) => {
    const app = new AppServer();
    await app.start();
    await use(app);
    await app.stop();
  },
});

test.use({ serviceWorkers: "allow" });

const CLIENT_DIR = fileURLToPath(new URL("../../dist/client", import.meta.url));

const offlineBar = (page: Page) => page.getByText("Brak połączenia", { exact: true });
const nothingSaved = (page: Page) => page.getByText("Na tym urządzeniu nie ma zapisanych psów");
const retryButton = (page: Page) => page.getByRole("button", { name: "Spróbuj ponownie" });
const signOutButton = (page: Page) => page.getByRole("button", { name: "Wyloguj się" });
const signedOutHeading = (page: Page) => page.getByRole("heading", { name: "Wylogowano na tym urządzeniu" });
const landingSignInLink = (page: Page) => page.getByRole("main").getByRole("link", { name: "Zaloguj się" });

/** Waits until the service worker has stored its files and answers for the pages opened from now on. */
async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
}

async function visitOnline(page: Page, app: AppServer) {
  await page.goto(app.url("/dashboard"));
  await expect(addButton(page)).toBeEnabled();
  await waitForServiceWorker(page);
}

/** The server renders the account's id into the dashboard, but not into the stored page. */
async function expectStoredPage(page: Page) {
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-account-id");
}

function readServiceWorker(): string {
  return readFileSync(path.join(CLIENT_DIR, "sw.js"), "utf8");
}

function readStoredAssets(): string[] {
  const json = /^const BUILD = (.*);$/m.exec(readServiceWorker())?.[1] ?? "";
  return (JSON.parse(json) as { assets: string[] }).assets;
}

function listBuiltFiles(folder: string): string[] {
  return readdirSync(path.join(CLIENT_DIR, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(CLIENT_DIR, path.join(entry.parentPath, entry.name)))
    .map((file) => `/${file.replaceAll(path.sep, "/")}`);
}

test("the service worker lists exactly the built assets and the icons", () => {
  const built = listBuiltFiles("_astro");
  expect(built.length).toBeGreaterThan(0);
  const stored = readStoredAssets();
  expect(stored.filter((file) => file.startsWith("/_astro/")).sort()).toEqual(built.sort());
  expect(stored.filter((file) => !file.startsWith("/_astro/")).sort()).toEqual(listBuiltFiles("icons").sort());
});

test("opens the saved dogs while the server is stopped, and recovers when it returns", async ({
  app,
  page,
  serverDogs,
}) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await visitOnline(page, app);
  const saved = await deviceData(page);
  expect(saved).toContain(name);

  await app.stop();
  await page.goto(app.url("/dashboard"));
  await expect(offlineBar(page)).toBeVisible();
  await expectStoredPage(page);
  await expect(entries(page, name)).toHaveCount(1);
  for (const button of [
    addButton(page),
    page.getByRole("button", { name: `Edytuj: ${name}` }),
    page.getByRole("button", { name: `Usuń: ${name}` }),
  ]) {
    await expect(button).toBeDisabled();
  }
  // The stored page looks signed out to the server, which must not erase anything.
  expect(await deviceData(page)).toBe(saved);

  const added = await serverDogs.create({ name: unique("Luna") });
  await app.start();
  await retryButton(page).click();
  await expect(offlineBar(page)).toBeHidden();
  await expect(addButton(page)).toBeEnabled();
  await expect(entries(page, added.name)).toHaveCount(1);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-account-id");
  await expect(addButton(page)).toBeEnabled();
});

test("opens a dog's saved vaccinations while the server is stopped", async ({
  app,
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  await serverVaccinations.create(dog, { given_on: "2025-03-10", next_due_on: "2026-03-10" });
  await visitOnline(page, app);

  await app.stop();
  await page.goto(app.url("/dashboard"));
  await expect(offlineBar(page)).toBeVisible();
  await expectStoredPage(page);
  await openVaccinations(page, dog.name);
  await expect(currentEntries(page)).toHaveCount(1);
  await expect(currentEntries(page)).toContainText("Wścieklizna");
  await expect(currentEntries(page)).toContainText("10 marca 2026");
  for (const button of [
    addVaccinationButton(page),
    page.getByRole("button", { name: /^Edytuj: Wścieklizna/ }),
    page.getByRole("button", { name: /^Usuń: Wścieklizna/ }),
  ]) {
    await expect(button).toBeDisabled();
  }

  await serverVaccinations.create(dog, { type: "lyme" });
  await app.start();
  await retryButton(page).click();
  await expect(offlineBar(page)).toBeHidden();
  await expect(currentEntries(page)).toHaveCount(2);
  await expect(addVaccinationButton(page)).toBeEnabled();
});

test("opens the saved dogs instead of a 503 page", async ({ app, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await visitOnline(page, app);

  app.setMode("failing");
  await page.goto(app.url("/dashboard"));
  await expect(offlineBar(page)).toBeVisible();
  await expectStoredPage(page);
  await expect(entries(page, name)).toHaveCount(1);
  await expect(addButton(page)).toBeDisabled();
});

test("opens the saved dogs when a page takes longer than 5 seconds", async ({ app, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await visitOnline(page, app);

  app.setMode("hanging");
  const start = Date.now();
  await page.goto(app.url("/dashboard"));
  const elapsed = Date.now() - start;
  expect(elapsed).toBeGreaterThan(4_500);
  expect(elapsed).toBeLessThan(9_000);
  await expectStoredPage(page);
  // The check for current dogs hangs too, so these can only be the saved ones.
  await expect(entries(page, name)).toHaveCount(1);
  await expect(addButton(page)).toBeDisabled();

  app.setMode("working");
  await expect(addButton(page)).toBeEnabled();
});

test("leaves other pages to the browser, so that none is replaced by the dogs", async ({ app, page }) => {
  await visitOnline(page, app);
  const link = app.url("/auth/confirm?token_hash=invalid");

  // On the sign-in page, a replacement would lead back to that page without end.
  app.setMode("failing");
  for (const url of [link, app.url("/auth/signin")]) {
    expect((await page.goto(url))?.status()).toBe(503);
    await expect(page.getByRole("heading", { name: "Service unavailable" })).toBeVisible();
    await expect(page).toHaveURL(url);
  }

  await app.stop();
  await expect(page.goto(link)).rejects.toThrow("ERR_CONNECTION_REFUSED");
});

test("does not store an offline page of another build, and tries again later", async ({ app, page }) => {
  const isRegistered = () => page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()));
  const pages = ['<h1>Twoje psy</h1><script src="/_astro/DogsApp.other-build.js"></script>', "<h1>Not the app</h1>"];
  for (const body of pages) {
    app.replaced.set("/offline", body);
    await page.goto(app.url("/"));
    await page.evaluate(() => navigator.serviceWorker.register("/sw.js").catch(() => undefined));
    await expect.poll(isRegistered).toBe(false);
  }

  app.replaced.clear();
  await page.reload();
  await waitForServiceWorker(page);
  await app.stop();
  await page.goto(app.url("/dashboard"));
  await expectStoredPage(page);
});

test("keeps the files of a newer version that is still being stored", async ({ app, context, page }) => {
  const withId = (id: string) => readServiceWorker().replace(/"id":"[^"]+"/, `"id":"${id}"`);
  const storages = (tab: Page) => tab.evaluate(() => caches.keys());
  const update = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
  await visitOnline(page, app);
  // Only a page opened under the first version makes the second one wait.
  await page.reload();

  app.replaced.set("/sw.js", withId("second"));
  await update();
  await expect
    .poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)))
    .toBe(true);

  const { promise: held, resolve: release } = Promise.withResolvers<string>();
  app.replaced.set("/offline", held);
  app.replaced.set("/sw.js", withId("third"));
  await update();
  await expect.poll(() => storages(page)).toContain("pet-health.third");

  // Closing the last page lets the second version take over while the third is still being stored.
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(app.url("/"));
  await expect
    .poll(() => reopened.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state))
    .toBe("activated");
  expect(await reopened.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting))).toBe(
    false,
  );
  expect(await storages(reopened)).toContain("pet-health.third");
  release("<h1>Twoje psy</h1>");
});

test("loads the app from the network when the device's storage fails", async ({ app, page }) => {
  const broken = 'caches.open = () => Promise.reject(new Error("Broken"));';
  const source = readServiceWorker();
  const handler = "const { request } = event;";
  expect(source).toContain(handler);
  app.replaced.set("/sw.js", source.replace(handler, `${handler} ${broken}`));
  await visitOnline(page, app);
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await expect(addButton(page)).toBeEnabled();
});

test("shows no dogs while the server is stopped after an online sign-out", async ({
  app,
  context,
  page,
  serverDogs,
}) => {
  const email = await useOwnAccount(context, "online-then-stopped");
  const { id, name } = await serverDogs.create({ name: unique("Burek") });
  await visitOnline(page, app);
  await expect(entries(page, name)).toHaveCount(1);
  // Nothing could remove the dog after the sign-out.
  await serverDogs.remove(id);

  await signOutButton(page).click();
  await expect(page).toHaveURL(app.url("/"));
  await expect(landingSignInLink(page)).toBeVisible();

  await app.stop();
  await page.goto(app.url("/dashboard"));
  await expect(nothingSaved(page)).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  expect(await deviceData(page)).not.toContain(name);
});

test("signs out from the page opened while the server is stopped", async ({ app, context, page, serverDogs }) => {
  const email = await useOwnAccount(context, "stopped");
  const { id, name } = await serverDogs.create({ name: unique("Burek") });
  await visitOnline(page, app);
  await serverDogs.remove(id);

  await app.stop();
  await page.goto(app.url("/dashboard"));
  await expect(offlineBar(page)).toBeVisible();
  await expect(entries(page, name)).toHaveCount(1);
  await signOutButton(page).click();

  // At once, and again when the app is reopened.
  for (const isReopened of [false, true]) {
    if (isReopened) await page.goto(app.url("/dashboard"));
    await expect(signedOutHeading(page)).toBeVisible();
    await expect(page.getByText("dokończymy wylogowanie, gdy tylko wróci")).toBeVisible();
    await expect(page.getByText(name)).toHaveCount(0);
    await expect(page.getByText(email)).toHaveCount(0);
    const stored = await deviceData(page);
    expect(stored).not.toContain(name);
    expect(stored).not.toContain(email);
  }

  await app.start();
  await retryButton(page).click();
  await expect(page).toHaveURL(app.url("/"));
  await expect(landingSignInLink(page)).toBeVisible();
  expect((await context.request.get("/api/dogs")).status()).toBe(401);
});

test.describe("in a browser that never signed in", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("asks to connect and sign in while the server is stopped", async ({ app, page }) => {
    await page.goto(app.url("/"));
    await waitForServiceWorker(page);
    // The service worker leaves the server's redirects to the browser.
    await page.goto(app.url("/dashboard"));
    await expect(page).toHaveURL(app.url("/auth/signin"));

    await app.stop();
    await page.goto(app.url("/dashboard"));
    await expect(nothingSaved(page)).toBeVisible();
    await expect(page.getByText("zaloguj się, gdy połączenie wróci")).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(0);
    await expect(addButton(page)).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(signOutButton(page)).toBeHidden();

    await app.start();
    await retryButton(page).click();
    await expect(page).toHaveURL(app.url("/auth/signin"));
  });
});

test("the service worker stores only the listed files and the offline page", async ({
  app,
  page,
  serverDogs,
  serverVaccinations,
}, testInfo) => {
  const dog = await serverDogs.create({ name: unique("Burek") });
  const { name } = dog;
  const vaccine = unique("Grypa");
  await serverVaccinations.create(dog, { type: "other", custom_name: vaccine });
  await visitOnline(page, app);
  // Again, now that the service worker sees every request.
  await page.goto(app.url("/"));
  await page.goto(app.url("/dashboard"));
  await expect(entries(page, name)).toHaveCount(1);
  await expect(addButton(page)).toBeEnabled();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  const accountId = (await page.locator("html").getAttribute("data-account-id")) ?? "";
  expect(accountId).not.toBe("");

  const stored = await page.evaluate(async () => {
    const files: { path: string; text: string }[] = [];
    for (const cacheName of await caches.keys()) {
      const cache = await caches.open(cacheName);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        files.push({ path: new URL(request.url).pathname, text: (await response?.text()) ?? "" });
      }
    }
    return files;
  });
  expect(stored.map((file) => file.path).sort()).toEqual(["/offline", ...readStoredAssets()].sort());
  for (const file of stored) {
    for (const secret of [name, vaccine, accountId, emailOf(testInfo.parallelIndex)]) {
      expect(file.text.includes(secret), `${file.path} contains ${secret}`).toBe(false);
    }
  }
  const offlinePage = stored.find((file) => file.path === "/offline")?.text;
  expect(offlinePage).toContain("Twoje psy");
  expect(offlinePage).not.toMatch(/<html[^>]*data-signed-out/);
});
