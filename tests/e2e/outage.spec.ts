import { expect, test } from "@playwright/test";
import { OUTAGE_APP_URL } from "./environment";

// A session whose token has not expired, so that the app has to ask Supabase about it.
const session = {
  access_token: "header.payload.signature",
  refresh_token: "refresh",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: "00000000-0000-4000-8000-000000000000" },
};
const cookie = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;

test.use({ baseURL: OUTAGE_APP_URL });

// Taking an outage for a sign-out would send people to sign in and erase the dogs saved on their devices.
test("an outage of the auth service does not look like a sign-out", async ({ request }) => {
  for (const path of ["/dashboard", "/api/dogs"]) {
    const response = await request.get(path, { headers: { Cookie: cookie }, maxRedirects: 0 });
    expect(response.status(), path).toBe(503);
    expect(response.headers()["set-cookie"], path).toBeUndefined();
    expect(await response.text(), path).not.toContain("data-signed-out=");
  }
  // Without a session there is nothing to ask about.
  expect((await request.get("/dashboard", { maxRedirects: 0 })).status()).toBe(302);
});

test("an outage does not make a confirmation link look invalid", async ({ request }) => {
  const response = await request.post("/api/auth/confirm", {
    headers: { Origin: "https://pet-health.test" },
    form: { token_hash: "some-token" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe("/auth/confirm?status=unavailable");
});
