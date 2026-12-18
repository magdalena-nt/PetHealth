// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs

import { URL } from "node:url";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const workerHeadersOnly = process.env.SMOKE_WORKER_HEADERS_ONLY === "1";
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const jar = new Map();

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function storeCookies(response) {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
    if (expired) jar.delete(name.trim());
    else jar.set(name.trim(), rest.join("="));
  }
}

async function request(path, { method = "GET", form, origin = BASE_URL } = {}) {
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(),
      Origin: origin,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  storeCookies(response);
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    headers: {
      "cache-control": response.headers.get("cache-control") ?? "",
      "referrer-policy": response.headers.get("referrer-policy") ?? "",
    },
  };
}

function matchesLocation(actual, { location, exactPath }) {
  if (location === undefined) return true;
  if (!exactPath) return actual.startsWith(location);
  if (!actual) return false;
  const target = URL.parse(actual, BASE_URL);
  return target?.origin === new URL(BASE_URL).origin && target.pathname === location;
}

const crossOriginConfirmationStep = [
  "cross-origin confirmation rejection includes security headers",
  () =>
    request("/api/auth/confirm", {
      method: "POST",
      form: { token_hash: "invalid" },
      origin: "https://attacker.example",
    }),
  {
    status: 403,
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
  },
];

const steps = workerHeadersOnly
  ? [crossOriginConfirmationStep]
  : [
      ["home renders", () => request("/"), { status: 200 }],
      ["dashboard redirects anonymous user", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
      [
        "same-origin confirmation recovery includes security headers",
        () => request("/api/auth/confirm", { method: "POST", form: { token_hash: "" } }),
        {
          status: 303,
          location: "/auth/confirm?status=invalid",
          headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
        },
      ],
      [
        "signup creates account",
        () => request("/api/auth/signup", { method: "POST", form: { email, password } }),
        { status: 302, location: "/auth/confirm-email" },
      ],
      [
        "signin rejects wrong password",
        () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong" } }),
        { status: 302, location: "/auth/signin?error=" },
      ],
      [
        "signin accepts correct password",
        () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
        { status: 302, location: "/dashboard", exactPath: true },
      ],
      ["dashboard renders for signed-in user", () => request("/dashboard"), { status: 200 }],
      [
        "signout clears session",
        () => request("/api/auth/signout", { method: "POST" }),
        { status: 302, location: "/" },
      ],
      ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
    ];

let failed = 0;
for (const [name, run, expected] of steps) {
  const actual = await run();
  const headersMatch = Object.entries(expected.headers ?? {}).every(([name, value]) => actual.headers[name] === value);
  const ok = actual.status === expected.status && matchesLocation(actual.location, expected) && headersMatch;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
    for (const [name, value] of Object.entries(expected.headers ?? {})) {
      console.log(`      expected ${name}: ${value}; received ${actual.headers[name] || "(missing)"}`);
    }
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
