import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Locator, type Page, test as base, expect } from "@playwright/test";
import type { Dog, DogValues } from "../../src/lib/dogs";
import { statePathOf } from "./accounts";
import { APP_URL } from "./environment";

/** Makes a name or breed that no other test, or leftover of an interrupted run, can share. */
export function unique(text: string): string {
  return `${text} ${randomUUID().slice(0, 8)}`;
}

/** The account's dogs on the server, reached past the page and its simulated failures. */
export class ServerDogs {
  readonly #createdIds = new Set<string>();
  readonly #request: APIRequestContext;

  constructor(request: APIRequestContext) {
    this.#request = request;
  }

  /** Marks a dog that this test creates, to be removed when it ends. */
  track(id: string) {
    this.#createdIds.add(id);
  }

  async create(values: Partial<DogValues> & Pick<DogValues, "name">): Promise<Dog> {
    const id = randomUUID();
    this.track(id);
    const response = await this.#request.post("/api/dogs", { data: { id, ...values } });
    expect(response.status()).toBe(201);
    return ((await response.json()) as { dog: Dog }).dog;
  }

  async list(): Promise<Dog[]> {
    const response = await this.#request.get("/api/dogs");
    expect(response.status()).toBe(200);
    return ((await response.json()) as { dogs: Dog[] }).dogs;
  }

  async edit({ id, name, breed, birth_date, version }: Dog, changes: Partial<DogValues>) {
    const data = { name, breed, birth_date, version, ...changes };
    const response = await this.#request.patch(`/api/dogs/${id}`, { data });
    expect(response.status()).toBe(200);
  }

  async remove(id: string) {
    // Without a body the app's cross-site check requires an origin.
    const response = await this.#request.delete(`/api/dogs/${id}`, { headers: { Origin: APP_URL } });
    expect([204, 404]).toContain(response.status());
    this.#createdIds.delete(id);
  }

  async removeCreated() {
    for (const id of this.#createdIds) await this.remove(id);
  }
}

export const test = base.extend<{ serverDogs: ServerDogs }>({
  storageState: async ({}, use, testInfo) => {
    await use(statePathOf(testInfo.parallelIndex));
  },
  serverDogs: [
    async ({ context }, use) => {
      const serverDogs = new ServerDogs(context.request);
      context.on("request", (request) => {
        if (request.method() !== "POST" || new URL(request.url()).pathname !== "/api/dogs") return;
        const { id } = request.postDataJSON() as { id: string };
        serverDogs.track(id);
      });
      await use(serverDogs);
      await serverDogs.removeCreated();
    },
    { auto: true },
  ],
});

export async function openDogs(page: Page) {
  await page.goto("/dashboard");
  // Enabled only after the server has confirmed the list; saved dogs may show earlier.
  await expect(addButton(page)).toBeEnabled();
}

export function addButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Dodaj (pierwszego )?psa$/ });
}

export function saveButton(page: Page): Locator {
  return page.getByRole("button", { name: "Zapisz" });
}

/** List entries containing the text, in the order shown. */
export function entries(page: Page, text: string): Locator {
  return page.getByRole("listitem").filter({ hasText: text });
}

export async function openEditForm(page: Page, name: string) {
  await page.getByRole("button", { name: `Edytuj: ${name}` }).click();
  await expect(page.getByLabel("Imię")).toHaveValue(name);
}

export { expect };

/** Everything the app has stored on the device, as text. */
export function deviceData(page: Page): Promise<string> {
  return page.evaluate(() => JSON.stringify(localStorage));
}

/** Makes the page check the server again, as when the person returns to the app. */
export async function returnToApp(page: Page) {
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
}
