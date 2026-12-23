# Manage a Dog Profile Implementation Plan

## Overview

Deliver S-02: a signed-in user can create, view, edit and remove private dog profiles on the protected home screen, in an installable PWA whose profiles stay readable offline and refresh from the server after reconnection. This is the first slice to implement the F-01 privacy and offline contract, so the table, on-device copy and sign-out behavior become the base for S-03 and S-04.

## Current State Analysis

- **Data:** there are no app tables, migrations or generated database types. The SSR Supabase client is untyped and uses the anon key with the user's session cookies, so row-level security (RLS) will apply to every query it makes (`src/lib/supabase.ts:5-21`).
- **Auth:** middleware protects `/dashboard` but ignores the error returned by `getUser()` (`src/middleware.ts:10-13`). A Supabase outage therefore produces `user = null` and a redirect to sign-in, indistinguishable from a real sign-out.
- **Home screen:** `/dashboard` is a generic starter page (`src/pages/dashboard.astro`). Sign-out is a plain form POST in two places (`src/pages/dashboard.astro`, `src/components/Topbar.astro`), and the endpoint ignores sign-out errors (`src/pages/api/auth/signout.ts`).
- **PWA:** there is no manifest, service worker or install-size icon; `public/favicon.png` is 32×32.
- **Language and branding:** auth pages are English, the configuration banner is Polish (`src/lib/config-status.ts:15`), the document language is `en`, and the landing page still advertises "10x Astro Starter" (`src/layouts/Layout.astro`, `src/components/Welcome.astro`).
- **Tests:** only `scripts/smoke.mjs` exists. Lint, type checks and smoke tests are run manually; there are no CI gates (`README.md`, Deployment).
- **Deployment:** every update to `master` deploys production through Cloudflare Workers Builds. Nothing applies database migrations, and preview and production share one hosted Supabase project (`context/deployment/deploy-plan.md`, Shared-project safeguards).

## Desired End State

A signed-in user opens Pet Health, sees their dogs in Polish alphabetical order, and can add, edit or permanently remove one. On Android the app can be installed from a button on the home screen. Without a connection the app opens, shows the active account's last refreshed dogs with an offline bar giving the refresh time, and blocks changes. Signing out, online or offline, removes the dogs from the device immediately. No other account can read or change them.

Verify with `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke`, `npm run test:access` and `npm run test:e2e`, followed by the Phase 6 hosted checks.

### Key Discoveries:

- The F-01 contract settles offline behavior: read-only, one active account, server-to-cache refresh only, clear on sign-out and before a switch, and "a failed check is not confirmation of revocation or renewed access" (`context/foundation/pet-data-access-offline-contract.md`).
- `@supabase/auth-js` reports network failures and gateway errors as `AuthRetryableFetchError`, so an outage can be told apart from a missing or rejected session.
- Astro's origin check covers form-like bodies and requests with no content type, but not `application/json` (`node_modules/astro/dist/core/app/origin-check.js`). Requiring JSON on write routes forces a cross-origin preflight, which these routes never approve.
- `getAppOrigin()` requires HTTPS outside development (`src/lib/app-origin.ts:11-14`), so sign-up through the UI fails in a locally built Worker. Browser tests must create accounts directly in local Supabase.
- The build writes static files to `dist/client`, with hashed assets in `dist/client/_astro`. The service worker needs that list, which is known only after the build.
- Local Supabase allows 30 sign-in or sign-up requests per 5 minutes per IP (`supabase/config.toml`), so tests must reuse accounts.

## What We're NOT Doing

- Offline creation, editing or removal, a queue of offline changes, or offline sign-in (F-01 contract).
- Vaccinations and reminders (S-03), or invitations, invitee access and revocation (S-04). Only owner access is implemented.
- iPhone installation guidance and iPhone verification. A basic `apple-touch-icon` is included, but Safari behavior is unverified until a later change.
- Archiving, restoring or undoing a removal; removal is permanent after confirmation.
- Approximate birth dates, a breed list, photos, or preventing two dogs from sharing a name.
- An expiry limit on offline data; the bar shows its age instead.
- Merging clashing edits; a stale save is refused and the current data is loaded.
- A language switcher, or translating the Supabase confirmation email, whose hosted template is owner-managed.
- Changing the existing all-devices scope of sign-out.
- GitHub Actions, automatic migrations, or automatic merge gates.

## Implementation Approach

The browser never talks to Supabase. A React island on `/dashboard` calls same-origin JSON routes under `/api/dogs`; these use the SSR client and the user's session, so RLS decides every read and write.

One browser-storage record holds the active account's ID and email, its dogs, and the last refresh time. A single record means two accounts' data cannot coexist, and a successful refresh replaces it completely, so dogs removed or revoked on the server disappear without separate reconciliation.

The service worker stores only build assets and an account-neutral `/offline` page. It never stores API responses or signed-in pages, leaving one place to clear on sign-out. `/dashboard` and `/offline` mount the same island, which decides from its last server check whether it is current or offline.

Use a small build integration for the service worker rather than a PWA plugin: the required behavior is narrow, and it avoids depending on a plugin's handling of the Cloudflare adapter's output layout.

## Critical Implementation Details

- **Offline page and purging:** pages the server confirms as signed-out clear the on-device record. `/offline` is fetched without credentials, so it also looks signed-out to the server; it must never carry the signed-out signal, or opening the app offline would erase the data it exists to show.
- **Late responses:** a refresh already in flight can finish after sign-out and write the dogs back, including from another tab. Capture a stored generation value before each request, increment it on every clear, and discard any response whose generation no longer matches.
- **What counts as offline:** do not rely on `navigator.onLine`. A check succeeds only when `/api/dogs` returns the expected JSON shape. Timeouts, 5xx responses, redirects and HTML from a clinic's Wi-Fi login page are failed checks and must leave the record untouched. Only a 401 from the app's own API confirms a sign-out.
- **Pending sign-out order:** a pending sign-out must finish before a sign-in, sign-up or confirmation form can be submitted. It carries the outgoing account ID, and the server ignores it when a different account is active, so it can never sign out the next user.
- **Birth date "today":** just after midnight in Poland the UTC date is still yesterday. The form compares with the device's local date; the server accepts up to one day after the current UTC date.

## Phase 1: Dogs Table and Access Rules

### Overview

Create the first app table with owner-only access enforced by the database, and prove it with two local accounts before any UI depends on it.

### Changes Required:

#### 1. Dogs migration

**File**: `supabase/migrations/<timestamp>_create_dogs.sql`

**Intent**: Store dog profiles so that the database itself enforces ownership, validity limits and edit versions.

**Contract**: Table `public.dogs`:

| Column                     | Rule                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| `id`                       | `uuid` primary key, default generated, may be supplied by the client                          |
| `owner_id`                 | `uuid not null default auth.uid()`, references `auth.users` with `on delete cascade`, indexed |
| `name`                     | `text not null`, trimmed length 1–80                                                          |
| `breed`                    | `text null`, trimmed length 1–80 when present                                                 |
| `birth_date`               | `date null`                                                                                   |
| `version`                  | `integer not null default 1`, incremented by a trigger on every update                        |
| `created_at`, `updated_at` | `timestamptz not null default now()`; the trigger maintains `updated_at`                      |

RLS is enabled, with separate select, insert, update and delete policies for `authenticated` requiring `owner_id = (select auth.uid())`; update checks both the old and new row. Revoke all access from `anon`. Grant `authenticated` select and delete, insert only on `id, name, breed, birth_date`, and update only on `name, breed, birth_date`, so ownership and version cannot be set by a client.

#### 2. Generated types and typed client

**Files**: `src/lib/database.types.ts`, `src/lib/supabase.ts`, `package.json`

**Intent**: Give queries types generated from the schema instead of hand-written ones.

**Contract**: `npm run db:types` regenerates and formats the file from local Supabase. `createClient` returns a client typed with `Database`; its behavior is unchanged.

#### 3. Access script

**Files**: `scripts/dogs-access.mjs`, `package.json`

**Intent**: Automate the owner and unrelated-account scenarios from the F-01 contract directly against the database.

**Contract**: `npm run test:access` creates two disposable accounts, checks allowed and denied operations as owner, unrelated account (using a known dog ID) and anonymous visitor, and exits non-zero on any failure. It must refuse to run, before creating anything, unless the Supabase URL and any app URL are loopback addresses. Never print keys or tokens.

### Success Criteria:

#### Automated Verification:

- The migration applies to local Supabase with `npx supabase migration up --local`, and `npm run db:types` leaves no uncommitted difference when run again.
- `npm run test:access` passes: the owner can create, read, edit and remove a dog; an unrelated account and an anonymous visitor can do none of these with a known dog ID; no client can set `owner_id` or `version`.
- `npm run test:access` exits with an error and creates nothing when given a non-loopback Supabase URL.
- `npm run lint`, `npx astro check` and `npm run build` pass after Phase 1.

#### Manual Verification:

- The `dogs` table in local Supabase Studio shows RLS enabled with four owner-only policies.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 2: Dog API and Reliable Sign-in Checks

### Overview

Expose dog operations through same-origin JSON routes, and make the server distinguish "signed out" from "could not check".

### Changes Required:

#### 1. Three-state sign-in check

**Files**: `src/middleware.ts`, `src/env.d.ts`

**Intent**: Stop an outage from being reported as a sign-out, because later phases erase private data on a confirmed sign-out.

**Contract**: Add `locals.authState: "authenticated" | "anonymous" | "unavailable"`; keep `locals.user`. A missing session or a definitive auth rejection is `anonymous`. A retryable fetch error, status 429 or 5xx, thrown error or missing Supabase configuration is `unavailable`. Protected pages redirect to sign-in only when `anonymous`; when `unavailable` they return a 503 Polish "try again" page. Protected responses send `Cache-Control: no-store`.

#### 2. Dog validation and ordering

**File**: `src/lib/dogs.ts`

**Intent**: Keep one definition of a valid dog and of list order for the server, form and offline list.

**Contract**: Export the client-facing `Dog` type (without `owner_id`), input parsing with per-field error codes, and a comparison function. Name is required; empty breed and birth date become `null`. Text is trimmed and limited to 80 characters. Birth date must be a real calendar date from 1980-01-01 up to the "today" rule in Critical Implementation Details. Order uses Polish collation by name, then oldest `created_at`, then `id`.

#### 3. Dog routes

**Files**: `src/pages/api/dogs/index.ts`, `src/pages/api/dogs/[id].ts`

**Intent**: Provide the operations the island needs, with outcomes it can act on reliably.

**Contract**: All responses are JSON with `Cache-Control: no-store`. Errors use `{ error: { code, fields? } }` with no raw database messages.

| Request                                                      | Success                                | Specific outcomes                                                                                                                     |
| ------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/dogs`                                              | 200 `{ account: { id, email }, dogs }` | —                                                                                                                                     |
| `POST /api/dogs` with client-generated `id`                  | 201 `{ dog }`                          | Same `id` and same values as an existing own dog: 200 with that dog. Same `id`, different values: 409 `conflict` with the current dog |
| `PATCH /api/dogs/:id` with all editable fields and `version` | 200 `{ dog }`                          | Stale version: 409 `conflict` with the current dog. Not visible: 404                                                                  |
| `DELETE /api/dogs/:id`                                       | 204                                    | Not visible: 404                                                                                                                      |

Every route returns 401 when `anonymous`, 503 when `unavailable` or the database cannot be reached, 422 for invalid fields, and 415 for a write body that is not JSON. The version condition belongs in the update query itself, not in a separate earlier read.

#### 4. API access checks

**File**: `scripts/dogs-access.mjs`

**Intent**: Verify authorization at the server as well as in the database, as F-01 requires.

**Contract**: With `BASE_URL` set to a loopback app, also exercise the routes through real sessions, including 401, 404 for another account's dog, 409 for a stale version, repeated creation, invalid input and a cross-origin write. Without `BASE_URL`, report that API checks were skipped.

### Success Criteria:

#### Automated Verification:

- `npm run test:access` with `BASE_URL` passes for owner, unrelated-account and anonymous requests to every dog route.
- A stale `version` returns 409 with the current dog and changes nothing; repeating a create with the same `id` leaves exactly one dog.
- Validation accepts a name-only dog and a birth date of today in Poland just after local midnight, and rejects a blank name, an 81-character name, 30 February and a date two days ahead.
- With the app pointed at an unreachable local Supabase address and a session cookie present, `/dashboard` and `/api/dogs` return 503, not a sign-in redirect or 401.
- `npm run smoke`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 2.

#### Manual Verification:

- Stopping local Supabase while signed in shows the Polish "try again" page on `/dashboard`, and restarting it restores access without signing in again.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 3: Polish Dog Screens and App Identity

### Overview

Give users the complete online dog-profile workflow in Polish, and replace the starter's branding.

### Changes Required:

#### 1. Dog list, form and removal

**Files**: `src/pages/dashboard.astro`, `src/components/dogs/`

**Intent**: Turn the protected home into the dog list, with create, view, edit and remove in one place suited to a phone.

**Contract**: The page mounts one `client:load` island and passes the server-confirmed account ID; server-rendered HTML contains no dog data or email. The list shows name, breed and birth date, with a missing birth date as "nieznana". An empty list offers adding the first dog. Reuse the existing `FormField`, `ServerError` and `Button` patterns; the pending state must follow the request, since `useFormStatus` in `SubmitButton` does not track a handler-driven fetch.

- One client-generated `id` is kept for a form until creation succeeds, so a retry after a timeout cannot create a second dog.
- On failure, typed values stay in the form.
- On 409, say the profile changed elsewhere and load the current values and version for review.
- On 404 while editing, say the dog no longer exists and refresh the list. On 404 while removing, treat it as removed.
- Removal uses an accessible dialog that names the dog, says it cannot be undone, and returns focus sensibly on cancel.

#### 2. Polish auth and shared pages

**Files**: `src/layouts/Layout.astro`, `src/pages/auth/*.astro`, `src/components/auth/*.tsx`, `src/components/Topbar.astro`, `src/pages/api/auth/{signin,signup,confirm}.ts`

**Intent**: Present one language throughout the app.

**Contract**: Document language is `pl` and all visible text, validation, accessibility labels and page titles are Polish. Supabase error codes map to Polish messages with a generic fallback; raw provider messages are not shown. Auth routes, redirects, the confirmation-button requirement and security headers stay unchanged.

#### 3. Pet Health landing page and icon

**Files**: `src/components/Welcome.astro`, `src/layouts/Layout.astro`, `public/icons/`, `public/favicon.png`

**Intent**: Replace starter branding with the product's name and a simple paw icon.

**Contract**: The landing page is a short Polish Pet Health welcome with sign-in and sign-up links, or a link to the dogs when signed in. Commit an SVG paw source plus 192 px and 512 px icons, a maskable 512 px icon with safe padding, a 180 px `apple-touch-icon` and a new favicon. Remove `public/template.png` if nothing references it.

#### 4. Playwright

**Files**: `package.json`, `playwright.config.ts`, `tests/e2e/`, `eslint.config.js`, `.gitignore`

**Intent**: Establish the browser tests that the privacy and offline phases depend on.

**Contract**: `npm run test:e2e` runs Chromium with a phone-sized viewport against a production build served locally by Wrangler, because the service worker exists only in builds. Setup refuses non-loopback app or Supabase URLs, and creates a small reusable set of accounts directly in local Supabase, within the sign-in rate limit.

### Success Criteria:

#### Automated Verification:

- `npm run test:e2e` covers adding a name-only dog, adding a full profile, editing, cancelling a removal and confirming a removal.
- `npm run test:e2e` covers two open edit forms: the second save shows the changed-elsewhere message, keeps the first save's breed, and loads the current values.
- `npm run test:e2e` confirms the order Ada, Azor, Luna, Łatka, and oldest-added first for two dogs with the same name.
- `npm run test:e2e` confirms that a create retried after a lost response results in one dog, and that typed values survive a failed save.
- `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 3.

#### Manual Verification:

- The landing, sign-in, sign-up, confirmation and dog screens read naturally in Polish, including error messages, with no starter branding left.
- The list, form and removal dialog are comfortable on a phone-sized screen and usable with only a keyboard.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 4: Private On-device Copy and Sign-out

### Overview

Keep the active account's dogs on the device, refresh them safely, and guarantee their removal at sign-out or account switch.

### Changes Required:

#### 1. On-device record

**File**: `src/lib/dog-cache.ts`

**Intent**: Put all reading, writing and clearing of private device data behind one module.

**Contract**: Uses `localStorage` for one versioned record `{ account: { id, email }, dogs, refreshedAt }`, a generation value and a pending sign-out marker holding only an account ID. Writes require the generation captured before the request. An unknown version or malformed record is discarded. If storage is unavailable the app still works online without offline data. Clearing notifies other open tabs through the `storage` event.

#### 2. Refresh and connection state

**Files**: `src/components/dogs/`

**Intent**: Show cached dogs quickly, then replace them with the server's current list and permissions.

**Contract**: The island compares the record's account with the server-confirmed account before first showing it, and clears on mismatch. It refreshes on load, on the browser's `online` event, when the app returns to the foreground, on a manual retry, and every 30 seconds while the last check failed; each check times out after 10 seconds. Outcomes:

- **Success:** replace the whole record and enable changes.
- **401:** clear the record and go to sign-in.
- **Any failed check:** keep the record, show the offline bar with the refresh date and time, and disable add, edit and remove. An open form keeps its typed values but cannot be saved.

Successful writes update the record from the server's response.

#### 3. Sign-out, including offline

**Files**: `src/pages/api/auth/signout.ts`, `src/layouts/Layout.astro`, `src/components/Topbar.astro`, a shared client script under `src/lib/`

**Intent**: Remove private data from the device at once and complete the server sign-out as soon as a connection allows.

**Contract**: Both sign-out controls use one flow: write the pending marker, clear the record, abort refreshes, then call the endpoint. Success removes the marker and goes to `/`. Failure leaves the marker and shows a Polish signed-out screen saying the sign-out will finish when connected; no dog data or account details remain visible. A shared script on every page completes any pending marker first and holds auth forms until it is done. If the marker cannot be stored, tell the user that sign-out needs a connection.

The endpoint keeps its form behavior (redirect to `/`). For JSON requests it accepts the expected account ID and returns 204 when that account's session is no longer active in this browser, including when another account is active, and 503 when this cannot be established.

#### 4. Clearing before an account switch

**Files**: `src/layouts/Layout.astro`, `src/components/auth/SignInForm.tsx`, `src/components/auth/SignUpForm.tsx`, `src/pages/auth/confirm.astro`

**Intent**: Ensure one account's dogs are gone before another account becomes active.

**Contract**: Submitting sign-in, sign-up or confirmation clears the record first. Pages the server confirms as `anonymous` carry a signal that clears it; `unavailable` pages and `/offline` never do. Pages restored by the browser's Back button recheck the record and marker before showing dogs.

### Success Criteria:

#### Automated Verification:

- `npm run test:e2e` confirms that a change made on the server while disconnected appears after reconnection, and that a dog removed on the server disappears from the device.
- `npm run test:e2e` confirms that timeouts, 503 responses and an HTML response to `/api/dogs` keep the saved dogs and disable changes, while a 401 clears them.
- `npm run test:e2e` confirms that online sign-out clears the dogs in every open tab, and that neither the Back button nor a delayed refresh brings them back.
- `npm run test:e2e` confirms that offline sign-out hides and clears the dogs immediately, and that the next connected page load ends the server session before sign-in is possible.
- `npm run test:e2e` confirms that a pending sign-out for account A never signs out account B, and that switching accounts never shows A's dogs to B.
- `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 4.

#### Manual Verification:

- With the network disabled in browser developer tools on an already open home screen, the offline bar shows a correct, understandable date and time, and the disabled controls make sense.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 5: Installable App and Offline Opening

### Overview

Make the app installable on Android and able to open from the home screen without a connection.

### Changes Required:

#### 1. Manifest and install button

**Files**: `public/manifest.webmanifest`, `src/layouts/Layout.astro`, `src/components/dogs/`

**Intent**: Let Android users install Pet Health from the home screen in one tap.

**Contract**: The manifest uses the name "Pet Health", language `pl`, `id` and `scope` `/`, `start_url` `/dashboard`, standalone display, the existing dark background colors and the Phase 3 icons. A dismissible card with an install button appears only when the browser offers installation, and stays hidden after dismissal or installation. Capture the browser's install event in an early page script, because it can fire before the island loads. Show no iPhone card.

#### 2. Offline page

**File**: `src/pages/offline.astro`

**Intent**: Provide an account-neutral page that can open the saved dogs without the server.

**Contract**: A public, `noindex`, server-rendered page that mounts the same island without an account ID and carries no signed-out signal. It shows one of three states: saved dogs with the offline bar; signed out with sign-out pending; or no saved data, asking the user to connect and sign in. Keep it server-rendered: prerendering would evaluate the Supabase configuration at build time and could freeze the "not configured" banner into the page.

#### 3. Service worker and build integration

**Files**: `src/service-worker/sw.js`, `integrations/service-worker.mjs`, `astro.config.mjs`, `src/layouts/Layout.astro`, `eslint.config.js`

**Intent**: Open the app reliably with no connection or a weak one, without storing private responses.

**Contract**: After the build, the integration writes `dist/client/sw.js` with a unique build ID and the list of all `_astro` assets and icons. The worker stores that list plus `/offline`, fetched without credentials and bypassing the HTTP cache. Registration happens only in production builds.

- **Page navigations:** network first; use `/offline` on network failure, a 5xx response or no response within 5 seconds.
- **Listed assets:** serve from storage first.
- **Everything else, including all `/api/` requests:** pass through untouched and never store.
- **Updates:** remove older stored versions only on activation, and do not force activation while old pages are open, so an open page never loses the assets it was built with.

#### 4. Documentation

**Files**: `README.md`, `AGENTS.md`

**Intent**: Keep setup, testing and limitation notes accurate for the next slices.

**Contract**: Document migrations and type generation, the two new test commands and their local-only restriction, the dog, offline and service-worker behavior, and the manual database step before a merge. Remove statements that no tables, PWA or test framework exist; state that iPhone behavior is unverified.

#### Addendum (2026-12-23, implementation review)

- `/offline` stands in only for `/dashboard`, not for every page navigation. On the sign-in page the fallback caused an endless redirect loop, and it could hide an email confirmation link.
- The on-device record from a newer format version is ignored but kept, which narrows the Phase 4 rule that an unknown version is discarded. Otherwise an older stored `/offline` could erase dogs saved by a newer build.

### Success Criteria:

#### Automated Verification:

- `npm run build` writes `dist/client/sw.js` whose asset list matches the files in `dist/client/_astro` exactly.
- `npm run test:e2e` confirms that after one online visit, with the local server stopped, opening `/dashboard` shows the saved dogs, the offline bar and disabled changes, and then recovers when the server returns.
- `npm run test:e2e` confirms that opening the app with the server stopped shows no dogs after an online or offline sign-out, and none for a browser that never signed in.
- `npm run test:e2e` confirms that service-worker storage contains only listed assets and `/offline`, with no API response, dashboard page, email or dog name.
- `npm run test:e2e` confirms that a 503 or a navigation slower than 5 seconds opens the saved dogs instead of an error page.
- `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 5.

#### Manual Verification:

- Chrome's Application panel reports the locally built app as installable, with correct name and icons.
- The install card appears in Chrome, installs the app, and does not return after installation or dismissal.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 6: Approved Hosted Rollout

### Overview

Apply the table to the shared hosted project before the code that needs it goes live, then verify preview and production. The owner performs the hosted database steps and approves each one separately; the agent never handles credentials. Never run the smoke, access or browser test suites against hosted services.

### Changes Required:

#### 1. Hosted table

**File**: `supabase/migrations/<timestamp>_create_dogs.sql` (applied, not changed)

**Intent**: Make the shared database ready without affecting the currently deployed app, which does not use the table.

**Contract**: The owner confirms the target project, links the Supabase CLI privately, reviews `npx supabase db push --dry-run`, and runs `npx supabase db push` only if the dogs migration is the sole pending change. Use the CLI rather than pasting SQL, so the migration is recorded and S-03 will not try to apply it again. Do not run `supabase config push` or reset the hosted database. This plan supersedes the earlier prohibition on linking and pushing, which applied to the initial deployment only.

#### 2. Preview, then production

**Files**: none (deployment steps from `README.md`, Manual verification and preview)

**Intent**: Prove the real hosted access rules and Android behavior before and after the merge.

**Contract**: Build and deploy the reviewed revision to `pethealth-preview`, and check it with two disposable accounts the owner controls. Preview writes to production data, so remove the test dogs afterward. Then clear the preview build selection, run the production dry run, and merge the PR only with explicit owner approval, since merging deploys production.

### Success Criteria:

#### Automated Verification:

- `npx supabase migration list` shows the dogs migration applied to both local and hosted databases, with no other pending migration.
- All local checks pass on the exact revision to be merged: `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke`, `npm run test:access` and `npm run test:e2e`.

#### Manual Verification:

- On preview, account A can add, edit and remove a dog, and account B sees none of A's dogs in the app or when requesting a known dog ID.
- On an Android phone, the preview app installs, opens in airplane mode with saved dogs and the offline bar, refreshes on reconnection, and shows no dogs after an offline sign-out.
- After the owner-approved merge, the production deployment matches the merged revision, sign-in and dog management work with an owned account, and test dogs are removed.

---

## Testing Strategy

### Unit Tests:

- No unit-test framework is added. Validation and authorization rules are checked in `scripts/dogs-access.mjs`; ordering, storage and connection rules are checked in the browser.

### Integration Tests:

- `npm run test:access`: database rules and API authorization with two accounts and an anonymous visitor.
- `npm run test:e2e`: dog management, edit clashes, refresh, clearing, account switching and offline opening in Chromium.
- `npm run smoke`: existing auth regression check.
- All three target local services only and refuse, or must not be given, hosted addresses. Browser network emulation may not reach service-worker requests, so offline-opening tests stop the local server instead.

### Manual Testing Steps:

1. Add a dog with only a name, then add its breed and birth date, and check the list order.
2. Open the same dog in two windows, save both, and check the changed-elsewhere message.
3. Disconnect, reopen the app, and check the offline bar, disabled controls and data time.
4. Sign out while disconnected, reopen the app, reconnect, and check that sign-in is required.
5. Repeat steps 3 and 4 with the installed app on an Android phone in airplane mode.

## Performance Considerations

Expected data is a handful of dogs per account, so the list has no paging, and one small storage record is sufficient. The 5-second navigation limit and 10-second refresh limit bound waiting on weak connections. S-03 should reconsider the storage choice only if vaccination data makes the record large.

## Migration Notes

- There is no existing pet data to convert. The table is additive, so it is safe to apply before the new app version.
- If production misbehaves, follow the README recovery steps for the Worker and leave the `dogs` table in place; the previous version ignores it. Dropping it would delete user data and needs separate approval.
- Rolling back to a version without `sw.js` does not remove service workers already installed on devices. They stay network-first, but if the worker itself is faulty, deploy a replacement `sw.js` that clears its storage and unregisters itself.

## References

- Roadmap item S-02: `context/foundation/roadmap.md`
- Requirements: `context/foundation/prd.md` (US-02, FR-002, Non-Functional Requirements, Access Control)
- Privacy and offline contract: `context/foundation/pet-data-access-offline-contract.md`
- Deployment safeguards: `context/deployment/deploy-plan.md`, `context/deployment/deploy-plan-branch-protection-addendum.md`, `README.md`
- Prior auth work: `context/archive/2026-12-18-complete-account-access/plan.md`
- Patterns to follow: `src/components/auth/SignInForm.tsx`, `src/pages/api/auth/confirm.ts`, `scripts/smoke.mjs`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Dogs Table and Access Rules

#### Automated

- [x] 1.1 The migration applies to local Supabase with `npx supabase migration up --local`, and `npm run db:types` leaves no uncommitted difference when run again. — dc9451f
- [x] 1.2 `npm run test:access` passes: the owner can create, read, edit and remove a dog; an unrelated account and an anonymous visitor can do none of these with a known dog ID; no client can set `owner_id` or `version`. — dc9451f
- [x] 1.3 `npm run test:access` exits with an error and creates nothing when given a non-loopback Supabase URL. — dc9451f
- [x] 1.4 `npm run lint`, `npx astro check` and `npm run build` pass after Phase 1. — dc9451f

#### Manual

- [x] 1.5 The `dogs` table in local Supabase Studio shows RLS enabled with four owner-only policies. — dc9451f

### Phase 2: Dog API and Reliable Sign-in Checks

#### Automated

- [x] 2.1 `npm run test:access` with `BASE_URL` passes for owner, unrelated-account and anonymous requests to every dog route. — dc9451f
- [x] 2.2 A stale `version` returns 409 with the current dog and changes nothing; repeating a create with the same `id` leaves exactly one dog. — dc9451f
- [x] 2.3 Validation accepts a name-only dog and a birth date of today in Poland just after local midnight, and rejects a blank name, an 81-character name, 30 February and a date two days ahead. — dc9451f
- [x] 2.4 With the app pointed at an unreachable local Supabase address and a session cookie present, `/dashboard` and `/api/dogs` return 503, not a sign-in redirect or 401. — dc9451f
- [x] 2.5 `npm run smoke`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 2. — dc9451f

#### Manual

- [x] 2.6 Stopping local Supabase while signed in shows the Polish "try again" page on `/dashboard`, and restarting it restores access without signing in again. — dc9451f

### Phase 3: Polish Dog Screens and App Identity

#### Automated

- [x] 3.1 `npm run test:e2e` covers adding a name-only dog, adding a full profile, editing, cancelling a removal and confirming a removal. — dc9451f
- [x] 3.2 `npm run test:e2e` covers two open edit forms: the second save shows the changed-elsewhere message, keeps the first save's breed, and loads the current values. — dc9451f
- [x] 3.3 `npm run test:e2e` confirms the order Ada, Azor, Luna, Łatka, and oldest-added first for two dogs with the same name. — dc9451f
- [x] 3.4 `npm run test:e2e` confirms that a create retried after a lost response results in one dog, and that typed values survive a failed save. — dc9451f
- [x] 3.5 `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 3. — dc9451f

#### Manual

- [x] 3.6 The landing, sign-in, sign-up, confirmation and dog screens read naturally in Polish, including error messages, with no starter branding left. — dc9451f
- [x] 3.7 The list, form and removal dialog are comfortable on a phone-sized screen and usable with only a keyboard. — dc9451f

### Phase 4: Private On-device Copy and Sign-out

#### Automated

- [x] 4.1 `npm run test:e2e` confirms that a change made on the server while disconnected appears after reconnection, and that a dog removed on the server disappears from the device. — dc9451f
- [x] 4.2 `npm run test:e2e` confirms that timeouts, 503 responses and an HTML response to `/api/dogs` keep the saved dogs and disable changes, while a 401 clears them. — dc9451f
- [x] 4.3 `npm run test:e2e` confirms that online sign-out clears the dogs in every open tab, and that neither the Back button nor a delayed refresh brings them back. — dc9451f
- [x] 4.4 `npm run test:e2e` confirms that offline sign-out hides and clears the dogs immediately, and that the next connected page load ends the server session before sign-in is possible. — dc9451f
- [x] 4.5 `npm run test:e2e` confirms that a pending sign-out for account A never signs out account B, and that switching accounts never shows A's dogs to B. — dc9451f
- [x] 4.6 `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 4. — dc9451f

#### Manual

- [x] 4.7 With the network disabled in browser developer tools on an already open home screen, the offline bar shows a correct, understandable date and time, and the disabled controls make sense. — dc9451f

### Phase 5: Installable App and Offline Opening

#### Automated

- [x] 5.1 `npm run build` writes `dist/client/sw.js` whose asset list matches the files in `dist/client/_astro` exactly. — dc9451f
- [x] 5.2 `npm run test:e2e` confirms that after one online visit, with the local server stopped, opening `/dashboard` shows the saved dogs, the offline bar and disabled changes, and then recovers when the server returns. — dc9451f
- [x] 5.3 `npm run test:e2e` confirms that opening the app with the server stopped shows no dogs after an online or offline sign-out, and none for a browser that never signed in. — dc9451f
- [x] 5.4 `npm run test:e2e` confirms that service-worker storage contains only listed assets and `/offline`, with no API response, dashboard page, email or dog name. — dc9451f
- [x] 5.5 `npm run test:e2e` confirms that a 503 or a navigation slower than 5 seconds opens the saved dogs instead of an error page. — dc9451f
- [x] 5.6 `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 5. — dc9451f

#### Manual

- [x] 5.7 Chrome's Application panel reports the locally built app as installable, with correct name and icons. — dc9451f
- [x] 5.8 The install card appears in Chrome, installs the app, and does not return after installation or dismissal. — dc9451f

### Phase 6: Approved Hosted Rollout

#### Automated

- [x] 6.1 `npx supabase migration list` shows the dogs migration applied to both local and hosted databases, with no other pending migration. — dc9451f
- [x] 6.2 All local checks pass on the exact revision to be merged: `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke`, `npm run test:access` and `npm run test:e2e`. — dc9451f

#### Manual

- [x] 6.3 On preview, account A can add, edit and remove a dog, and account B sees none of A's dogs in the app or when requesting a known dog ID. — dc9451f
- [x] 6.4 On an Android phone, the preview app installs, opens in airplane mode with saved dogs and the offline bar, refreshes on reconnection, and shows no dogs after an offline sign-out. — dc9451f
- [x] 6.5 After the owner-approved merge, the production deployment matches the merged revision, sign-in and dog management work with an owned account, and test dogs are removed. — dc9451f
