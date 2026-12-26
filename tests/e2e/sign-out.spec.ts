import type { BrowserContext, Page } from "@playwright/test";
import { PASSWORD, emailOf, otherAccountOf, statePathOf } from "./accounts";
import { APP_URL } from "./environment";
import {
  addButton,
  currentEntries,
  deviceData,
  entries,
  expect,
  openDogs,
  openVaccinations,
  returnToApp,
  test,
  unique,
} from "./fixtures";
import { useOwnAccount } from "./session";

const signOutButton = (page: Page) => page.getByRole("button", { name: "Wyloguj się" });
const signedOutHeading = (page: Page) => page.getByRole("heading", { name: "Wylogowano na tym urządzeniu" });
const signInButton = (page: Page) => page.getByRole("button", { name: "Zaloguj się" });

async function accountIdOf(context: BrowserContext): Promise<string> {
  const response = await context.request.get("/api/dogs");
  expect(response.status()).toBe(200);
  return ((await response.json()) as { account: { id: string } }).account.id;
}

function sendSignOut(context: BrowserContext, accountId: unknown) {
  return context.request.post("/api/auth/signout", { data: { accountId } });
}

async function fillSignInForm(page: Page, email: string) {
  // Enabled once React runs the form. Anything typed before that would be lost.
  await expect(signInButton(page)).toBeEnabled();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło", { exact: true }).fill(PASSWORD);
}

/** Records whether the text ever shows on the page, even for a moment. */
async function watchFor(page: Page, text: string): Promise<() => Promise<boolean>> {
  await page.addInitScript((watched) => {
    const state = window as unknown as { wasShown?: boolean };
    new MutationObserver(() => {
      if (document.documentElement.textContent.includes(watched)) state.wasShown = true;
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, text);
  return () => page.evaluate(() => (window as unknown as { wasShown?: boolean }).wasShown ?? false);
}

test("an online sign-out clears every tab, and nothing brings the dogs back", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}) => {
  await useOwnAccount(context, "online");
  const dog = await serverDogs.create({ name: unique("Burek") });
  const { id, name } = dog;
  const vaccine = unique("Grypa");
  await serverVaccinations.create(dog, { type: "other", custom_name: vaccine });
  const other = await context.newPage();
  await openDogs(other);
  await openDogs(page);
  expect(await deviceData(page)).toContain(vaccine);
  await page.getByRole("link", { name: "Pet Health" }).click();
  await expect(page).toHaveURL("/");

  // A refresh in the other tab gets its answer only after the sign-out.
  const { promise: held, resolve: respond } = Promise.withResolvers<undefined>();
  let isFetched = false;
  await other.route("**/api/dogs", async (route) => {
    const response = await route.fetch();
    isFetched = true;
    await held;
    await route.fulfill({ response }).catch(() => undefined);
  });
  await returnToApp(other);
  await expect.poll(() => isFetched).toBe(true);
  // Nothing could remove the dog after the sign-out.
  await serverDogs.remove(id);

  await signOutButton(page).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("main").getByRole("link", { name: "Zaloguj się" })).toBeVisible();
  await expect(entries(other, name)).toHaveCount(0);
  respond(undefined);
  await expect(other).toHaveURL("/");
  await expect(other.getByRole("main").getByRole("link", { name: "Zaloguj się" })).toBeVisible();
  expect(await deviceData(page)).not.toContain(name);

  await page.goBack();
  await expect(page).toHaveURL("/auth/signin");
  await expect(page.getByText(name)).toHaveCount(0);
  const stored = await deviceData(page);
  expect(stored).not.toContain(name);
  expect(stored).not.toContain(vaccine);
});

test("an offline sign-out clears the dogs at once and ends the session before anyone can sign in", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}) => {
  const email = await useOwnAccount(context, "offline");
  const oldCookies = await context.cookies();
  const dog = await serverDogs.create({ name: unique("Burek") });
  const { id, name } = dog;
  const vaccine = unique("Grypa");
  await serverVaccinations.create(dog, { type: "other", custom_name: vaccine });
  await openDogs(page);
  await expect(entries(page, name)).toHaveCount(1);
  await openVaccinations(page, name);
  await expect(currentEntries(page)).toContainText(vaccine);
  expect(await deviceData(page)).toContain(vaccine);
  await serverDogs.remove(id);

  await context.setOffline(true);
  await signOutButton(page).click();
  await expect(signedOutHeading(page)).toBeFocused();
  await expect(page.getByText("dokończymy wylogowanie, gdy tylko wróci")).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
  await expect(page.getByText(vaccine)).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  const stored = await deviceData(page);
  expect(stored).not.toContain(name);
  expect(stored).not.toContain(vaccine);
  expect(stored).not.toContain(email);

  // Back online, but the sign-out request is held up for a while.
  const { promise: held, resolve: proceed } = Promise.withResolvers<undefined>();
  await context.route("**/api/auth/signout", async (route) => {
    await held;
    await route.continue().catch(() => undefined);
  });
  await context.setOffline(false);
  await page.goto("/auth/signin");
  await expect(signedOutHeading(page)).toBeVisible();
  await expect(signInButton(page)).toHaveCount(0);

  proceed(undefined);
  await expect(page).toHaveURL("/");
  const old = await context.browser()?.newContext({ baseURL: APP_URL });
  await old?.addCookies(oldCookies);
  expect((await old?.request.get("/api/dogs"))?.status()).toBe(401);
  await old?.close();
  expect((await context.request.get("/api/dogs")).status()).toBe(401);

  await page.goto("/auth/signin");
  await fillSignInForm(page, email);
  await signInButton(page).click();
  await expect(page).toHaveURL("/dashboard");
  await expect(addButton(page)).toBeEnabled();
});

test("an outdated tab does not cancel the pending sign-out of another account", async ({ context, page }) => {
  const outdated = await context.newPage();
  await outdated.goto("/");
  await useOwnAccount(context, "outdated-tab");
  const accountId = await accountIdOf(context);
  await openDogs(page);
  await context.setOffline(true);
  await signOutButton(page).click();
  await expect(signedOutHeading(page)).toBeVisible();

  await signOutButton(outdated).click();
  await expect(signedOutHeading(outdated)).toBeVisible();
  expect(await deviceData(outdated)).toContain(accountId);

  await context.setOffline(false);
  await expect(outdated).toHaveURL("/");
  await expect(outdated.getByRole("main").getByRole("link", { name: "Zaloguj się" })).toBeVisible();
  expect((await context.request.get("/api/dogs")).status()).toBe(401);
  expect(await deviceData(outdated)).not.toContain("pending-sign-out");
});

test("forms that sign someone in wait for a pending sign-out", async ({ browser }) => {
  // The server already sees nobody signed in here, for example because the answer to the sign-out was lost.
  const context = await browser.newContext({ baseURL: APP_URL });
  const page = await context.newPage();
  const forms = [
    ["/auth/signin", "Zaloguj się"],
    ["/auth/signup", "Załóż konto"],
    ["/auth/confirm?token_hash=invalid", "Potwierdź adres e-mail"],
  ];
  for (const [path, name] of forms) {
    const button = page.getByRole("button", { name });
    await context.route("**/api/auth/signout", (route) => route.abort());
    await page.goto(path);
    await expect(button).toBeEnabled();
    await page.evaluate(() => {
      localStorage.setItem("pet-health.pending-sign-out", "00000000-0000-4000-8000-000000000000");
    });
    await page.reload();
    await expect(page.getByRole("status")).toContainText("Najpierw musimy dokończyć poprzednie wylogowanie");
    await expect(button).toBeDisabled();

    await context.unroute("**/api/auth/signout");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(button).toBeEnabled();
    await expect(page.getByRole("status")).toBeEmpty();
    expect(await deviceData(page)).not.toContain("pending-sign-out");
  }
  await context.close();
});

test("the signed-out screen finishes by itself when the connection returns", async ({ context, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await context.setOffline(true);
  await signOutButton(page).click();
  await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible();
  // Answered here, because a real sign-out would end the sessions other tests use.
  await page.route("**/api/auth/signout", (route) => route.fulfill({ status: 204 }));
  await context.setOffline(false);
  await expect(page).toHaveURL("/");
  expect(await deviceData(page)).not.toContain(name);
  expect(await deviceData(page)).not.toContain("pending-sign-out");
});

test("a pending sign-out hides the dogs again when the app is reopened", async ({ context, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await context.route("**/api/auth/signout", (route) => route.fulfill({ status: 503 }));
  await signOutButton(page).click();
  await expect(page.getByText("dokończymy wylogowanie, gdy tylko wróci")).toBeVisible();

  const reopened = await context.newPage();
  const wasShown = await watchFor(reopened, name);
  await reopened.goto("/dashboard");
  await expect(reopened.getByText("dokończymy wylogowanie, gdy tylko wróci")).toBeVisible();
  expect(await wasShown()).toBe(false);
  expect(await deviceData(reopened)).not.toContain(name);
});

test("a pending sign-out of one account never signs out another", async ({ context, page, serverDogs }, testInfo) => {
  const outgoing = await serverDogs.create({ name: unique("Burek") });
  await openDogs(page);
  await context.setOffline(true);
  await signOutButton(page).click();
  await expect(signedOutHeading(page)).toBeVisible();

  const cookies = await context.cookies();
  const other = await context
    .browser()
    ?.newContext({ storageState: statePathOf(otherAccountOf(testInfo.parallelIndex)) });
  if (!other) throw new Error("The test needs a browser.");
  await context.clearCookies();
  await context.addCookies(await other.cookies());
  await other.close();

  const wasShown = await watchFor(page, outgoing.name);
  const signedOut = page.waitForResponse("**/api/auth/signout");
  // Before going online, or the screen that is still open would finish the sign-out.
  await page.goto("about:blank");
  await context.setOffline(false);
  await page.goto("/dashboard");
  expect((await signedOut).status()).toBe(204);
  await expect(addButton(page)).toBeEnabled();
  await expect(page.getByText(emailOf(otherAccountOf(testInfo.parallelIndex)))).toBeVisible();
  expect(await wasShown()).toBe(false);
  expect(await deviceData(page)).not.toContain("pending-sign-out");
  expect((await context.request.get("/api/dogs")).status()).toBe(200);

  // For the fixture, which removes this test's dogs.
  await context.clearCookies();
  await context.addCookies(cookies);
});

test("switching accounts never shows one account's dogs to the other", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}, testInfo) => {
  const outgoing = await serverDogs.create({ name: unique("Burek") });
  const vaccine = unique("Grypa");
  await serverVaccinations.create(outgoing, { type: "other", custom_name: vaccine });
  const cookies = await context.cookies();
  const oldTab = await context.newPage();
  await openDogs(oldTab);
  await openDogs(page);
  expect(await deviceData(page)).toContain(outgoing.name);
  expect(await deviceData(page)).toContain(vaccine);

  await page.goto("/auth/signin");
  const email = emailOf(otherAccountOf(testInfo.parallelIndex));
  await fillSignInForm(page, email);
  expect(await deviceData(page)).toContain(outgoing.name);
  await page.evaluate(() => {
    // Runs after the form's own handler.
    window.addEventListener("submit", () => {
      sessionStorage.setItem("savedAtSubmit", JSON.stringify(localStorage));
    });
  });
  // The old tab asks for the dogs again while the sign-in is under way, still as the old account, and gets its answer
  // only once the new account is active.
  const { promise: held, resolve: respond } = Promise.withResolvers<undefined>();
  let isFetched = false;
  await oldTab.route("**/api/dogs", async (route) => {
    const response = await route.fetch();
    isFetched = true;
    await held;
    await route.fulfill({ response }).catch(() => undefined);
  });
  await page.route("**/api/auth/signin", async (route) => {
    await expect.poll(() => isFetched).toBe(true);
    await route.continue();
  });
  const wasShown = await watchFor(page, outgoing.name);
  await signInButton(page).click();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByText(email)).toBeVisible();
  const savedAtSubmit = await page.evaluate(() => sessionStorage.getItem("savedAtSubmit"));
  expect(savedAtSubmit).toContain("generation");
  expect(savedAtSubmit).not.toContain(outgoing.name);
  expect(savedAtSubmit).not.toContain(vaccine);
  expect(await wasShown()).toBe(false);

  // The old tab finds out by itself; returning to it would cancel the late answer.
  respond(undefined);
  await expect(oldTab.getByText(email)).toBeVisible();
  await expect(oldTab.getByText(outgoing.name)).toHaveCount(0);
  expect(await deviceData(page)).toContain(email);
  expect(await deviceData(page)).not.toContain(outgoing.name);
  expect(await deviceData(page)).not.toContain(vaccine);

  await context.clearCookies();
  await context.addCookies(cookies);
});

test("another tab does not save the dogs again while a sign-in is under way", async ({
  page,
  context,
  serverDogs,
}, testInfo) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  const oldTab = await context.newPage();
  await openDogs(oldTab);
  await page.goto("/auth/signin");
  await fillSignInForm(page, emailOf(otherAccountOf(testInfo.parallelIndex)));
  // Never answered.
  await page.route("**/api/auth/signin", () => undefined);
  const refreshed = oldTab.waitForResponse("**/api/dogs");
  await signInButton(page).click({ noWaitAfter: true });
  await refreshed;
  await expect(addButton(oldTab)).toBeEnabled();
  await expect(entries(oldTab, name)).toBeVisible();
  expect(await deviceData(oldTab)).not.toContain(name);

  // The sign-in did not happen, and the next page from the server ends the wait for it.
  await openDogs(oldTab);
  await expect.poll(() => deviceData(oldTab)).toContain(name);
});

test("saved dogs of another account are cleared before anything is shown", async ({
  context,
  page,
  serverDogs,
  serverVaccinations,
}, testInfo) => {
  const outgoing = await serverDogs.create({ name: unique("Burek") });
  const vaccine = unique("Grypa");
  await serverVaccinations.create(outgoing, { type: "other", custom_name: vaccine });
  const cookies = await context.cookies();
  await openDogs(page);
  expect(await deviceData(page)).toContain(vaccine);
  const state = statePathOf(otherAccountOf(testInfo.parallelIndex));
  const other = await context.browser()?.newContext({ storageState: state });
  await context.clearCookies();
  await context.addCookies((await other?.cookies()) ?? []);
  await other?.close();

  const wasShown = await watchFor(page, outgoing.name);
  await page.route("**/api/dogs", (route) => route.abort());
  await page.goto("/dashboard");
  await expect(page.getByRole("alert")).toContainText("Nie udało się wczytać psów");
  expect(await wasShown()).toBe(false);
  expect(await deviceData(page)).not.toContain(outgoing.name);
  expect(await deviceData(page)).not.toContain(vaccine);

  await context.clearCookies();
  await context.addCookies(cookies);
});

// Playwright turns off the browser's in-memory page cache, so these events stand in for leaving and returning.
test("a page restored by the Back button rechecks before showing dogs", async ({ context, page, serverDogs }) => {
  const { name } = await serverDogs.create({ name: unique("Burek") });
  const sendEvent = (type: string) =>
    page.evaluate((eventType) => window.dispatchEvent(new PageTransitionEvent(eventType, { persisted: true })), type);
  await openDogs(page);
  await sendEvent("pagehide");
  await expect(entries(page, name)).toBeHidden();
  await sendEvent("pageshow");
  await expect(entries(page, name)).toBeVisible();

  await context.route("**/api/auth/signout", (route) => route.fulfill({ status: 503 }));
  await sendEvent("pagehide");
  // As if another page had signed out meanwhile; storage events do not reach the page that writes.
  await page.evaluate(() => {
    const { accountId } = document.documentElement.dataset;
    localStorage.setItem("pet-health.pending-sign-out", accountId ?? "");
  });
  await sendEvent("pageshow");
  await expect(signedOutHeading(page)).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});

test("the endpoint ends only the session of the expected account", async ({ context }, testInfo) => {
  expect((await sendSignOut(context, undefined)).status()).toBe(422);
  const ownId = await accountIdOf(context);
  const state = statePathOf(otherAccountOf(testInfo.parallelIndex));
  const other = await context.browser()?.newContext({ storageState: state, baseURL: APP_URL });
  if (!other) throw new Error("The test needs a browser.");
  expect((await sendSignOut(other, ownId)).status()).toBe(204);
  expect((await other.request.get("/api/dogs")).status()).toBe(200);
  await other.clearCookies();
  expect((await sendSignOut(other, ownId)).status()).toBe(204);
  await other.close();
  expect(await accountIdOf(context)).toBe(ownId);
});
