import { expect, test } from "./fixtures";

test("the landing page leads a signed-in user to the dogs", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Pet Health");
  await page.getByRole("link", { name: "Przejdź do swoich psów" }).click();
  await expect(page.getByRole("heading", { name: "Twoje psy" })).toBeVisible();
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the landing page offers signing in and up in Polish", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(page.getByRole("heading", { name: "Pet Health" })).toBeVisible();
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Zaloguj się" })).toHaveAttribute("href", "/auth/signin");
    await expect(main.getByRole("link", { name: "Załóż konto" })).toHaveAttribute("href", "/auth/signup");
  });

  test("auth pages show Polish messages and never the text from the URL", async ({ page }) => {
    await page.goto("/auth/signin?error=invalid_credentials");
    await expect(page.getByRole("alert")).toHaveText("Nieprawidłowy adres e-mail lub hasło.");
    await page.goto("/auth/signup?error=Raw%20provider%20message");
    await expect(page.getByRole("alert")).toHaveText("Coś poszło nie tak. Spróbuj ponownie za chwilę.");
  });

  test("a confirmation counts even if the page it leads to fails", async ({ page }) => {
    await page.goto("/auth/confirm?token_hash=some-token");
    // The endpoint's answer to a valid link, leading to a page with an error status.
    await page.route("**/api/auth/confirm", (route) =>
      route.fulfill({ status: 303, headers: { Location: "/no-such-page" } }),
    );
    await page.getByRole("button", { name: "Potwierdź adres e-mail" }).click();
    await expect(page).toHaveURL("/no-such-page");
  });
});
