import { randomUUID } from "node:crypto";
import { type APIRequestContext, type Locator, type Page, test as base, expect } from "@playwright/test";
import type { Dog, DogValues } from "../../src/lib/dogs";
import type { Vaccination, VaccinationValues } from "../../src/lib/vaccinations";
import { statePathOf } from "./accounts";
import { APP_URL } from "./environment";

/** Makes a name, breed or vaccine that no other test, or leftover of an interrupted run, can share. */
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

/** Vaccinations on the server. They disappear with their dog, so they need no cleanup of their own. */
export class ServerVaccinations {
  readonly #request: APIRequestContext;

  constructor(request: APIRequestContext) {
    this.#request = request;
  }

  async create(dog: Dog, values: Partial<VaccinationValues> = {}): Promise<Vaccination> {
    const data = { id: randomUUID(), dog_id: dog.id, type: "rabies", given_on: "2025-03-10", ...values };
    const response = await this.#request.post("/api/vaccinations", { data });
    expect(response.status()).toBe(201);
    return ((await response.json()) as { vaccination: Vaccination }).vaccination;
  }

  async list(dog: Dog): Promise<Vaccination[]> {
    const response = await this.#request.get("/api/dogs");
    expect(response.status()).toBe(200);
    const { vaccinations } = (await response.json()) as { vaccinations: Vaccination[] };
    return vaccinations.filter((vaccination) => vaccination.dog_id === dog.id);
  }

  async edit(vaccination: Vaccination, changes: Partial<VaccinationValues>) {
    const { id, type, custom_name, given_on, next_due_on, version } = vaccination;
    const data = { type, custom_name, given_on, next_due_on, version, ...changes };
    const response = await this.#request.patch(`/api/vaccinations/${id}`, { data });
    expect(response.status()).toBe(200);
  }

  async remove({ id }: Vaccination) {
    // Without a body the app's cross-site check requires an origin.
    const response = await this.#request.delete(`/api/vaccinations/${id}`, { headers: { Origin: APP_URL } });
    expect(response.status()).toBe(204);
  }
}

export const test = base.extend<{ serverDogs: ServerDogs; serverVaccinations: ServerVaccinations }>({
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
  serverVaccinations: async ({ context }, use) => {
    await use(new ServerVaccinations(context.request));
  },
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

/** Dogs in the list whose entry contains the text, in the order shown. */
export function entries(page: Page, text: string): Locator {
  return page.getByRole("list", { name: "Twoje psy" }).getByRole("listitem").filter({ hasText: text });
}

/** Opens a dog's vaccinations from the list of dogs. */
export async function openVaccinations(page: Page, dogName: string) {
  await page.getByRole("button", { name: `Szczepienia: ${dogName}` }).click();
  await expect(page.getByRole("heading", { name: `Szczepienia: ${dogName}` })).toBeVisible();
}

/** The dog's vaccinations that count, in the order shown. */
export function currentEntries(page: Page): Locator {
  return page.getByRole("list", { name: "Aktualne szczepienia" }).getByRole("listitem");
}

export function addVaccinationButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Dodaj (pierwsze )?szczepienie$/ });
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
