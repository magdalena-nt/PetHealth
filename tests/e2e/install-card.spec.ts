import type { Page } from "@playwright/test";
import { addButton, expect, openDogs, test } from "./fixtures";

const card = (page: Page) => page.getByRole("region", { name: "Zainstaluj Pet Health" });

/** Runs in the page. Test browsers never offer installation themselves, so this stands in for the browser. */
function offerInstallation() {
  const event = new Event("beforeinstallprompt", { cancelable: true });
  const prompt = () => {
    document.documentElement.dataset.prompted = "";
    return Promise.resolve({ outcome: "accepted" });
  };
  window.dispatchEvent(Object.assign(event, { prompt }));
  document.documentElement.dataset.offered = "";
}

/** Offers installation on every page as soon as its body begins, which is before the island loads. */
async function offerEarly(page: Page) {
  await page.addInitScript(`
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      observer.disconnect();
      (${offerInstallation.toString()})();
    }).observe(document, { childList: true, subtree: true });
  `);
}

async function openWithOffer(page: Page) {
  await openDogs(page);
  await expect(page.locator("html")).toHaveAttribute("data-offered");
}

test("offers installation until it is dismissed", async ({ page }) => {
  await offerEarly(page);
  await openWithOffer(page);
  await expect(card(page)).toBeVisible();
  await openWithOffer(page);
  await expect(card(page)).toBeVisible();

  await card(page).getByRole("button", { name: "Nie, dziękuję" }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeFocused();
  await openWithOffer(page);
  await expect(card(page)).toHaveCount(0);
});

test("installs only when the browser offers it, and does not ask again", async ({ page }) => {
  await openDogs(page);
  await expect(card(page)).toHaveCount(0);

  await page.evaluate(offerInstallation);
  await card(page).getByRole("button", { name: "Zainstaluj" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-prompted");
  await expect(card(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));

  await offerEarly(page);
  await openWithOffer(page);
  await expect(card(page)).toHaveCount(0);
  await expect(addButton(page)).toBeVisible();
});

test("does not offer an app installed from the browser's menu", async ({ page }) => {
  await offerEarly(page);
  await openWithOffer(page);
  await expect(card(page)).toBeVisible();

  await addButton(page).click();
  await expect(card(page)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await page.getByRole("button", { name: "Anuluj" }).click();
  await expect(addButton(page)).toBeEnabled();
  await expect(card(page)).toHaveCount(0);
});

test("the manifest describes an app that opens the dogs", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const response = await request.get("/manifest.webmanifest");
  expect(response.headers()["content-type"]).toContain("application/manifest+json");
  const manifest = (await response.json()) as { icons: { src: string }[] };
  expect(manifest).toMatchObject({ name: "Pet Health", lang: "pl", start_url: "/dashboard", display: "standalone" });
  expect(manifest.icons.length).toBeGreaterThan(0);
  for (const { src } of manifest.icons) {
    expect((await request.get(src)).headers()["content-type"]).toBe("image/png");
  }
});
