# Record a Vaccination and Its Reminder Implementation Plan

## Overview

Deliver S-03, the roadmap's north star: a signed-in owner records a dog's vaccination, confirms or changes the suggested next date, and sees upcoming and overdue vaccinations on the home screen. Vaccinations follow the same privacy and offline contract as dog profiles: owner-only, readable offline, changed only online.

## Current State Analysis

- **Data:** `public.dogs` is the only app table. It has owner-only row-level security (RLS), column grants, and a trigger that maintains `version` and `updated_at` (`supabase/migrations/20261223100200_create_dogs.sql`).
- **API:** `src/lib/dogs-api.ts` holds both generic helpers (`dogRoute`, `json`, `fail`, `readJsonBody`, `isUuid`, `unwrap`) and dog-specific ones. `GET /api/dogs` returns `{ account, dogs }`; writes return the affected dog.
- **On-device copy:** `src/lib/dog-cache.ts` keeps one `localStorage` record, `{ account, dogs, refreshedAt }`, at format version 1. `src/components/dogs/dog-sync.ts` is the only code that refreshes it, and its `change()` works on a list of dogs only.
- **Screens:** `src/components/dogs/DogsApp.tsx` switches between a list and a form inside one island. `FormField` supports inputs but not a select. The removal dialog says only that the profile will disappear (`RemoveDogDialog.tsx:65-67`).
- **Tests:** `scripts/dogs-access.mjs` checks the database and API with two accounts and an anonymous visitor. Playwright covers the browser. There is no unit test framework.
- **Supabase link:** the CLI is now linked to the hosted project. `.env` and `.dev.vars` still point to local Supabase, so the app and tests are unaffected, but some CLI commands target the hosted database by default.

## Desired End State

On the home screen the owner sees an alert listing every dog's vaccinations that are overdue or due within 30 days. Each dog's card opens its vaccinations screen, where the owner can add, edit and remove entries. Choosing a type and a given date fills in a next date 12 months later, which the owner can confirm, change or clear. Without a connection, the alert and the vaccinations stay readable and changes are blocked. No other account can read or change them.

Verify with `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke`, `npm run test:access` (with `BASE_URL`) and `npm run test:e2e`, followed by the Phase 5 hosted checks.

### Key Discoveries:

- The F-01 contract already settles access and offline behavior for a pet's "associated records": read-only offline, refreshed from the server only, and cleared at sign-out and before an account switch (`context/foundation/pet-data-access-offline-contract.md`).
- The generation check, pending sign-out and sign-in guard in `dog-cache.ts` protect the whole record. Vaccinations stored inside that record inherit them; a second record would need all of them again.
- A saved record from a newer format is ignored but kept, and an older one is discarded (`dog-cache.ts`, `parseRecord` and `isFromNewerBuild`).
- An RLS refusal and a missing column grant share the Postgres code `42501` (`scripts/dogs-access.mjs`, `checkNoGrant`), so the code alone does not prove that a dog is missing.
- The service worker replaces only `/dashboard` with `/offline` (`src/service-worker/sw.js`). A separate page URL for vaccinations would not open offline.
- The browser tests' `entries()` helper counts every list item containing a dog's name (`tests/e2e/fixtures.ts`). An alert that also names dogs in list items would break those counts.

## What We're NOT Doing

- Push notifications, email reminders, calendar export, or any alert outside the app.
- A full vaccination history view. Replaced entries appear only in a closed section on the dog's screen, so that mistakes can be corrected.
- Different intervals per type, puppy schedules, or veterinary advice. Every type suggests 12 months.
- Veterinary appointments, medication, documents, batch numbers, clinics or notes.
- Offline creation, editing or removal.
- Sharing with invitees (S-04). Only owner access is implemented.
- Moving a vaccination to another dog; remove it and add it again.
- Checking the given date against the dog's birth date.
- Snoozing or dismissing an alert. It ends when a newer vaccination of that type is recorded, or when the next date is changed or cleared.
- Separate page URLs or Back-button navigation between the island's views; this matches the current dog form.
- A new unit test framework, GitHub Actions, or automatic migrations.

## Implementation Approach

Add a `vaccinations` table whose access derives from the dog it belongs to, with no owner column of its own. Deleting a dog deletes its vaccinations.

Writes go through new `/api/vaccinations` routes that follow the dog routes: client-generated IDs for safe retries, a `version` for refusing stale edits, JSON only, and the same error shape. Reads stay in one place: `GET /api/dogs` also returns `vaccinations`. One request therefore still decides whether the app is current, offline or signed out, and one device record still holds everything private.

The reminder rules are pure functions in a shared module: which entry counts for each type, what is overdue or upcoming, and in what order. They run on the device, so the alert stays correct offline as days pass.

## Critical Implementation Details

- **Linked CLI:** until Phase 5, pass `--local` to every Supabase CLI command that accepts it, and never run `db push`, `db reset --linked` or `config push`. Hosted Supabase serves production.
- **Rollout order:** once deployed, `GET /api/dogs` needs the new table, and the whole home screen depends on that route. The hosted migration must be applied before the preview deployment and before the merge. The currently deployed version is unaffected by the extra table.
- **Which day it is:** reminders use the device's local date and compare `YYYY-MM-DD` values, not timestamps. As for birth dates, the server accepts a given date up to one day after the current UTC date, because just after midnight in Poland the UTC date is still yesterday.

## Phase 1: Vaccinations Table and Access Rules

### Overview

Create the table with access enforced by the database, and prove it with two local accounts before any code depends on it.

### Changes Required:

#### 1. Vaccinations migration

**File**: `supabase/migrations/<timestamp>_create_vaccinations.sql`

**Intent**: Store vaccinations so that only the owner of the dog can read or change them, and so that invalid combinations cannot be stored.

**Contract**: Table `public.vaccinations`:

| Column                     | Rule                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| `id`                       | `uuid` primary key, default generated, may be supplied by the client                                      |
| `dog_id`                   | `uuid not null`, references `public.dogs` with `on delete cascade`, indexed                               |
| `type`                     | `text not null`, one of `rabies`, `core`, `leptospirosis`, `kennel_cough`, `lyme`, `other`                |
| `custom_name`              | `text null`; required with a trimmed length of 1–80 when `type` is `other`, and null for every other type |
| `given_on`                 | `date not null`                                                                                           |
| `next_due_on`              | `date null`; later than `given_on` when present                                                           |
| `version`                  | `integer not null default 1`, incremented on every update                                                 |
| `created_at`, `updated_at` | `timestamptz not null default now()`; `updated_at` maintained by the trigger                              |

Reuse the existing trigger function `public.set_dog_edit_metadata()`; its body is not specific to dogs. Enable RLS with separate select, insert, update and delete policies for `authenticated`, each requiring that the row's dog has `owner_id = (select auth.uid())`. State the owner condition explicitly instead of relying on the visibility of the dog: S-04 will make dogs visible to invitees, who must not gain write access that way.

Revoke all access first, as in the dogs migration. Grant `authenticated` select and delete, insert on `id, dog_id, type, custom_name, given_on, next_due_on`, and update on `type, custom_name, given_on, next_due_on`.

#### 2. Generated types

**File**: `src/lib/database.types.ts`

**Intent**: Give queries on the new table generated types.

**Contract**: Regenerate with `npm run db:types`, which already targets local Supabase. Do not edit by hand.

#### 3. Database access checks

**Files**: `scripts/dogs-access.mjs`, `scripts/vaccinations-access.mjs`, `scripts/access-helpers.mjs`

**Intent**: Prove the access rules for vaccinations without making the existing script much longer or creating more accounts.

**Contract**: `npm run test:access` remains the only command and still uses one pair of accounts, because local sign-ins are rate limited. Move the shared check, connection and loopback helpers to `access-helpers.mjs`; `dogs-access.mjs` runs the vaccination checks from the new file. The refusal of non-local addresses must still happen before anything is created.

### Success Criteria:

#### Automated Verification:

- The migration applies with `npx supabase migration up --local`, and running `npm run db:types` again leaves no difference in the generated file.
- `npm run test:access` confirms that the owner can add, read, edit and remove a vaccination, and that an unrelated account and an anonymous visitor can do none of these with known IDs, including adding one to the owner's dog.
- `npm run test:access` confirms that no client can set `version` or change `dog_id`, and that removing a dog removes its vaccinations.
- `npm run test:access` confirms that the database rejects an unknown type, `other` without a name, a name on any other type, and a next date on or before the given date.
- `npm run test:access` still exits with an error and creates nothing when given a non-loopback Supabase URL.
- `npm run lint`, `npx astro check` and `npm run build` pass after Phase 1.

#### Manual Verification:

- The `vaccinations` table in local Supabase Studio shows RLS enabled with four owner-only policies.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 2: Vaccination Rules and API

### Overview

Define the date and reminder rules once, and expose vaccinations through the app's own JSON routes.

### Changes Required:

#### 1. Vaccination rules

**File**: `src/lib/vaccinations.ts`

**Intent**: Keep one definition of a valid vaccination, the suggested date and the reminder rules for the server and the browser.

**Contract**: Export the client-facing `Vaccination` type and its shape check, the type list with Polish names and a 12-month interval for each, input parsing with per-field error codes, and the functions below. Reuse the text and calendar-date parsing in `src/lib/dogs.ts` rather than copying it.

| Rule              | Definition                                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type names        | Wścieklizna, Podstawowe (choroby zakaźne), Leptospiroza, Kaszel kenelowy, Borelioza, Inne                                                                                                                                    |
| Given date        | Required, from 1980-01-01 up to today                                                                                                                                                                                        |
| Next date         | Optional; later than the given date and at most 10 years after it                                                                                                                                                            |
| Suggested date    | Same day 12 months later; 29 February gives 28 February                                                                                                                                                                      |
| Entry that counts | Per dog and type, the entry with the latest given date; for equal dates, the one added later, then the higher `id`. For `other`, the typed name is part of the type, ignoring letter case and repeated or surrounding spaces |
| Reminder          | Only for an entry that counts and has a next date. Overdue when that date is before today; upcoming from 30 days before it up to and including the day itself                                                                |
| Reminder order    | By next date, then dog name in Polish collation, then vaccination name, then `id`                                                                                                                                            |

An entry that counts but has no next date produces no reminder and does not bring back an older one. Vaccinations of a dog that is not in the list are ignored.

#### 2. Shared API helpers

**Files**: `src/lib/api.ts`, `src/lib/dogs-api.ts`, `src/pages/api/dogs/`

**Intent**: Let both groups of routes use the same sign-in, error and JSON handling.

**Contract**: Move the generic parts of `dogs-api.ts`, including the route wrapper and the version check in `[id].ts`, to `api.ts`. The behavior of the dog routes does not change, in particular that a 401 is sent only when the auth service confirms that the session ended.

#### 3. Vaccination routes

**Files**: `src/pages/api/vaccinations/index.ts`, `src/pages/api/vaccinations/[id].ts`

**Intent**: Provide writes whose outcomes the form can act on reliably.

**Contract**: Same response conventions as the dog routes: JSON, `Cache-Control: no-store`, `{ error: { code, fields? } }`, and 401, 415, 422 and 503 with the same meaning.

| Request                                                               | Success               | Specific outcomes                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/vaccinations` with a client-generated `id` and `dog_id`    | 201 `{ vaccination }` | Same `id`, dog and values as an own entry: 200 with that entry. Same `id`, anything different: 409 `conflict` with the current entry. `id` used by an entry that is not visible: 409 `id_taken`. Dog missing or not owned: 404 `dog_not_found`, the same for both cases |
| `PATCH /api/vaccinations/:id` with every editable field and `version` | 200 `{ vaccination }` | Stale version: 409 `conflict` with the current entry. Not visible: 404 `not_found`                                                                                                                                                                                      |
| `DELETE /api/vaccinations/:id`                                        | 204                   | Not visible: 404 `not_found`                                                                                                                                                                                                                                            |

After a `42501` on create, look the dog up and answer `dog_not_found` only if it is not visible; otherwise treat the refusal as an unexpected error. An edit that omits `custom_name` or `next_due_on` is invalid, so that an omission never erases a stored value.

#### 4. Vaccinations in the list response

**File**: `src/pages/api/dogs/index.ts`

**Intent**: Keep one server check for everything the home screen shows.

**Contract**: `GET /api/dogs` returns `{ account, dogs, vaccinations }`, with vaccinations as a flat list carrying `dog_id`. Read both in one embedded query, so that the lists always match each other. Dog objects keep their current shape everywhere.

#### 5. API access checks

**File**: `scripts/vaccinations-access.mjs`

**Intent**: Verify authorization and validation at the server too, as F-01 requires.

**Contract**: With `BASE_URL` set, exercise every vaccination route through real sessions, as the dog checks do. Without it, report that API checks were skipped.

### Success Criteria:

#### Automated Verification:

- `npm run test:access` with `BASE_URL` passes for owner, unrelated-account, anonymous and cross-origin requests to every vaccination route.
- `npm run test:access` confirms that `GET /api/dogs` returns the owner's vaccinations and none of another account's, and that adding a vaccination to an unknown dog and to another account's dog gives the same 404 response.
- `npm run test:access` confirms that a stale `version` returns 409 with the current entry and changes nothing, and that repeating a create leaves exactly one entry.
- `npm run test:access` confirms that a given date of today in Poland just after local midnight is accepted, and that a given date two days ahead, a missing type, a next date equal to the given date and one more than 10 years later are rejected.
- `npm run smoke`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 2.

**Implementation Note**: This phase has no manual checks. Continue after all automated verification passes.

---

## Phase 3: On-device Copy and Dog's Vaccinations Screen

### Overview

Keep vaccinations with the saved dogs, and give each dog a screen where they can be added, edited and removed.

### Changes Required:

#### 1. Saved record and refresh

**Files**: `src/lib/dog-cache.ts`, `src/components/dogs/dog-sync.ts`, `src/components/dogs/api.ts`

**Intent**: Extend the existing private copy to vaccinations without adding a second place to protect or clear.

**Contract**: The record becomes `{ account, dogs, vaccinations, refreshedAt }` at format version 2, under the same storage key. A version 1 record is discarded, because treating it as "no vaccinations" would falsely say that nothing is due. `DogSync` holds both lists, and a confirmed write can change either; removing a dog also drops its vaccinations. A response from `/api/dogs` without a valid `vaccinations` list is a failed check, like any other unexpected shape.

#### 2. Dog's vaccinations screen

**Files**: `src/components/dogs/DogsApp.tsx`, `src/components/dogs/DogList.tsx`, new components in `src/components/vaccinations/`

**Intent**: Let the owner see a dog's current vaccination dates and correct any entry.

**Contract**: Each dog card gets a "Szczepienia" button, which also works offline. It opens a view in the same island, headed with the dog's name, with a button back to the dogs. The view lists the entry that counts for each type, ordered by next date with entries that have none last. Each shows the vaccine, the given date, and the next date or "bez kolejnej dawki", and marks an overdue date in words, not only by color. Replaced entries sit in a "Starsze wpisy" section, closed by default and shown only when there are any. Every entry can be edited and removed. An empty list offers adding the first vaccination.

If a refresh shows that the dog no longer exists, return to the list and say so. Focus handling follows the existing list, form and dialog.

#### 3. Vaccination form

**Files**: new form in `src/components/vaccinations/`, `src/components/auth/FormField.tsx` or a matching select field beside it

**Intent**: Make recording a vaccination quick, while leaving the final date to the owner.

**Contract**: Fields: type (nothing preselected), name (only for "Inne"), given date and next date. Behavior of the next date:

- While adding, it follows the suggestion for the chosen type and given date until the owner changes or clears it.
- Once the owner has changed it, and always when editing a stored entry, it is never overwritten. When it differs from the current suggestion, a button showing the suggested date applies it.
- When it is empty, the form says that there will be no reminder.
- A partly typed date is an error, not an empty date.

Retries, clashing edits, failed saves, blocked saving offline and missing entries behave as in `DogForm.tsx`: one `id` is kept until creation succeeds, typed values survive a failure, and a 409 loads the current entry for review. On `dog_not_found`, return to the refreshed dog list and say that the dog no longer exists.

#### 4. Removal dialogs

**Files**: `src/components/dogs/RemoveDogDialog.tsx`, a shared dialog or a counterpart in `src/components/vaccinations/`

**Intent**: Confirm permanent removals with accurate consequences.

**Contract**: Removing a vaccination asks for confirmation, naming the vaccine, given date and dog. The dog's dialog now says that its vaccinations are removed too. Share the dialog's behavior instead of copying it. As for dogs, 404 on removal counts as removed.

#### 5. Browser tests

**Files**: `tests/e2e/fixtures.ts`, `tests/e2e/vaccinations.spec.ts`, `tests/e2e/saved-dogs.spec.ts`, `tests/e2e/offline-opening.spec.ts`, `tests/e2e/sign-out.spec.ts`

**Intent**: Cover the new screen and extend the privacy checks to vaccinations.

**Contract**: Add server-side vaccination helpers to the fixtures; cleanup relies on removing the dog. Limit `entries()` to the dog list by its accessible name, so that other list items naming a dog are not counted. Update the tests that depend on format version 1.

### Success Criteria:

#### Automated Verification:

- `npm run test:e2e` covers adding a vaccination with the suggested date, with a changed date and without a next date, using "Inne" with a typed name, editing, cancelling a removal and confirming a removal.
- `npm run test:e2e` confirms the date rules: 29 February 2024 suggests 28 February 2025, the suggestion follows the given date until changed by hand, and editing the given date of a stored entry keeps its next date and offers the new suggestion.
- `npm run test:e2e` confirms that a newer entry of the same type moves the older one to "Starsze wpisy", that an older entry added later does not replace it, that removing the newer one restores the older, and that for equal given dates the entry added later counts.
- `npm run test:e2e` confirms that "Inne" names differing only in letter case or spaces count as one type, and different names do not.
- `npm run test:e2e` confirms that a create retried after a lost response leaves one entry, that typed values survive a failed save, and that the second of two clashing edits is refused and loads the current entry.
- `npm run test:e2e` confirms that vaccinations are readable but not changeable offline, including after opening the app with the server stopped, and that a change made on the server appears after reconnection.
- `npm run test:e2e` confirms that sign-out and an account switch remove vaccinations from the device, that a version 1 record is discarded, and that removing a dog removes its vaccinations from the saved copy.
- `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 3.

#### Manual Verification:

- The vaccinations screen, form and dialogs read naturally in Polish, and are comfortable on a phone-sized screen and usable with only a keyboard.
- The five listed vaccine types and their Polish names match what the owner sees in their dogs' vaccination books.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 4: Home Screen Alert and Documentation

### Overview

Show what is due as soon as the app opens, which completes the PRD's primary success criterion.

### Changes Required:

#### 1. Upcoming vaccinations alert

**Files**: `src/components/dogs/DogsApp.tsx`, a new component in `src/components/vaccinations/`

**Intent**: Make overdue and upcoming vaccinations of all dogs impossible to miss on the home screen.

**Contract**: A section headed "Nadchodzące szczepienia" appears above the dog list, using the Phase 2 reminder rules and the device's local date at each render. Each item names the dog and the vaccine and gives the date with a relative description, such as "za 24 dni", "dzisiaj" or "po terminie". Overdue items come first and are marked in words as well as by color. Choosing an item opens that dog's vaccinations, also offline.

With at least one dog but no reminders, show one short line saying that no saved dates fall within the next 30 days; do not imply that the dogs are fully vaccinated. With no dogs, show no section. While data is loading or failed to load, show neither the section nor that line. The section must not be announced again by screen readers at each automatic refresh.

#### 2. Documentation

**Files**: `README.md`, `AGENTS.md`

**Intent**: Keep the guides accurate, including the consequences of the linked CLI.

**Contract**: Describe the vaccination table, routes, reminder rules and the extended on-device copy, and remove the statement that vaccinations are not implemented. State that the CLI may be linked to the hosted project, so local work passes `--local`. In "Database changes before a merge", say that an agent may run the read-only `migration list --linked` and `db push --dry-run --linked`, while only the owner runs the actual push.

### Success Criteria:

#### Automated Verification:

- `npm run test:e2e` confirms the reminder window with a fixed device date of 1 March 2027: dates of 25 March, 31 March, 1 March and 20 February 2027 are shown, 1 April and 20 May 2027 are not, and only 20 February is overdue.
- `npm run test:e2e` confirms that a date of 20 May 2027 appears once the device date is 20 April 2027, including while offline.
- `npm run test:e2e` confirms the order by next date across several dogs, and that choosing an item opens that dog's vaccinations.
- `npm run test:e2e` confirms that recording a newer vaccination of the same type, or clearing the next date, removes an overdue item, and that removing the newer vaccination brings the item back.
- `npm run test:e2e` covers the PRD flow in one test: add a dog, add a vaccination, confirm the suggested date and see the reminder on the home screen.
- `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 4.

#### Manual Verification:

- With several dogs, one overdue and one upcoming date, the alert is understandable at a glance on a phone-sized screen.
- With no dates due, the short line does not suggest that the dogs are fully vaccinated.

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before starting the next phase.

---

## Phase 5: Approved Hosted Rollout

### Overview

Add the table to the shared hosted database before the code that needs it goes live, then verify preview and production. Never run the smoke, access or browser test suites against hosted services.

### Changes Required:

#### 1. Hosted table

**File**: `supabase/migrations/<timestamp>_create_vaccinations.sql` (applied, not changed)

**Intent**: Make the shared database ready while the deployed app keeps working.

**Contract**: The agent runs only `npx supabase migration list --linked` and `npx supabase db push --dry-run --linked`, and shows the results. If the vaccinations migration is the only pending change and the owner confirms that the linked project is the right one, the owner runs `npx supabase db push --linked`. The agent never runs the push and never handles credentials; if a check asks for a password, the owner runs it. Do not reset the hosted database or run `config push`.

#### 2. Preview, then production

**Files**: none (deployment steps from `README.md`, Manual verification and preview)

**Intent**: Prove the hosted access rules and Android behavior before and after the merge.

**Contract**: After the hosted migration, build and deploy the reviewed revision to `pethealth-preview` with the owner's approval, and check it with two disposable accounts the owner controls. Preview writes to production data, so remove the test dogs afterward. Then clear the preview build selection and run the production dry run. Merge the PR only with explicit owner approval, since merging deploys production.

### Success Criteria:

#### Automated Verification:

- Before the push, `npx supabase db push --dry-run --linked` lists the vaccinations migration as the only pending change; after it, `npx supabase migration list --linked` shows no pending migration.
- All local checks pass on the exact revision to be merged: `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke`, `npm run test:access` and `npm run test:e2e`.

#### Manual Verification:

- After the hosted migration and before the merge, the current production app still lists and saves dogs.
- On preview, account A can add, edit and remove a vaccination and sees its reminder, and account B sees none of A's vaccinations.
- On an Android phone, the preview app shows the alert and vaccinations in airplane mode, blocks changes, refreshes on reconnection, and shows nothing after an offline sign-out.
- After the owner-approved merge, the production deployment matches the merged revision, dogs and vaccinations work with an owned account, and test data is removed.

---

## Testing Strategy

### Unit Tests:

- No unit test framework is added. Validation and authorization are checked in the access scripts; suggested dates and reminder rules are checked in the browser with a fixed device date.

### Integration Tests:

- `npm run test:access`: database rules and API authorization for dogs and vaccinations, with two accounts and an anonymous visitor.
- `npm run test:e2e`: managing vaccinations, replacement, reminders, offline reading and clearing in Chromium.
- `npm run smoke`: existing auth regression check.
- All three target local services only.

### Manual Testing Steps:

1. Add a rabies vaccination given 11.5 months ago, accept the suggested date, and check that the home screen shows it as upcoming.
2. Add one given 13 months ago for another dog, and check that it is overdue and listed first.
3. Record today's rabies vaccination for that dog, and check that the overdue item disappears and the older entry moves to "Starsze wpisy".
4. Edit an entry's given date, and check that the next date stays and the new suggestion is offered.
5. Disconnect, reopen the app, and check that the alert and vaccinations are readable and changes are blocked.
6. Remove a dog, and check that its reminder disappears.

## Performance Considerations

A handful of dogs with a few vaccinations a year keeps both the response and the saved record small, so there is no paging. Local Supabase limits a query to 1,000 rows (`supabase/config.toml`, `max_rows`), far above the expected volume.

## Migration Notes

- The table is new and additive; there is no existing data to convert. Apply it before deploying the new version.
- The first visit with the new version replaces the on-device record. If the new build's stored offline page is opened before any successful online visit with that build, it shows nothing saved until a connection returns. No server data is lost.
- If production misbehaves, follow the README recovery steps for the Worker and leave the table in place; the previous version ignores it. Dropping it would delete user data and needs separate approval.

## References

- Roadmap item S-03: `context/foundation/roadmap.md`
- Requirements: `context/foundation/prd.md` (US-03, FR-003, FR-004, Business Logic, Non-Goals)
- Privacy and offline contract: `context/foundation/pet-data-access-offline-contract.md`
- Previous slice: `context/archive/2026-12-23-manage-dog-profile/plan.md`
- Patterns to follow: `supabase/migrations/20261223100200_create_dogs.sql`, `src/lib/dogs.ts`, `src/lib/dogs-api.ts`, `src/components/dogs/DogForm.tsx`, `src/components/dogs/dog-sync.ts`, `scripts/dogs-access.mjs`
- Deployment: `README.md` (Database changes before a merge, Manual verification and preview)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Vaccinations Table and Access Rules

#### Automated

- [x] 1.1 The migration applies with `npx supabase migration up --local`, and running `npm run db:types` again leaves no difference in the generated file. — 52246ac
- [x] 1.2 `npm run test:access` confirms that the owner can add, read, edit and remove a vaccination, and that an unrelated account and an anonymous visitor can do none of these with known IDs, including adding one to the owner's dog. — 52246ac
- [x] 1.3 `npm run test:access` confirms that no client can set `version` or change `dog_id`, and that removing a dog removes its vaccinations. — 52246ac
- [x] 1.4 `npm run test:access` confirms that the database rejects an unknown type, `other` without a name, a name on any other type, and a next date on or before the given date. — 52246ac
- [x] 1.5 `npm run test:access` still exits with an error and creates nothing when given a non-loopback Supabase URL. — 52246ac
- [x] 1.6 `npm run lint`, `npx astro check` and `npm run build` pass after Phase 1. — 52246ac

#### Manual

- [x] 1.7 The `vaccinations` table in local Supabase Studio shows RLS enabled with four owner-only policies. — 52246ac

### Phase 2: Vaccination Rules and API

#### Automated

- [x] 2.1 `npm run test:access` with `BASE_URL` passes for owner, unrelated-account, anonymous and cross-origin requests to every vaccination route. — c36f3fb
- [x] 2.2 `npm run test:access` confirms that `GET /api/dogs` returns the owner's vaccinations and none of another account's, and that adding a vaccination to an unknown dog and to another account's dog gives the same 404 response. — c36f3fb
- [x] 2.3 `npm run test:access` confirms that a stale `version` returns 409 with the current entry and changes nothing, and that repeating a create leaves exactly one entry. — c36f3fb
- [x] 2.4 `npm run test:access` confirms that a given date of today in Poland just after local midnight is accepted, and that a given date two days ahead, a missing type, a next date equal to the given date and one more than 10 years later are rejected. — c36f3fb
- [x] 2.5 `npm run smoke`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 2. — c36f3fb

### Phase 3: On-device Copy and Dog's Vaccinations Screen

#### Automated

- [x] 3.1 `npm run test:e2e` covers adding a vaccination with the suggested date, with a changed date and without a next date, using "Inne" with a typed name, editing, cancelling a removal and confirming a removal. — 4a874ba
- [x] 3.2 `npm run test:e2e` confirms the date rules: 29 February 2024 suggests 28 February 2025, the suggestion follows the given date until changed by hand, and editing the given date of a stored entry keeps its next date and offers the new suggestion. — 4a874ba
- [x] 3.3 `npm run test:e2e` confirms that a newer entry of the same type moves the older one to "Starsze wpisy", that an older entry added later does not replace it, that removing the newer one restores the older, and that for equal given dates the entry added later counts. — 4a874ba
- [x] 3.4 `npm run test:e2e` confirms that "Inne" names differing only in letter case or spaces count as one type, and different names do not. — 4a874ba
- [x] 3.5 `npm run test:e2e` confirms that a create retried after a lost response leaves one entry, that typed values survive a failed save, and that the second of two clashing edits is refused and loads the current entry. — 4a874ba
- [x] 3.6 `npm run test:e2e` confirms that vaccinations are readable but not changeable offline, including after opening the app with the server stopped, and that a change made on the server appears after reconnection. — 4a874ba
- [x] 3.7 `npm run test:e2e` confirms that sign-out and an account switch remove vaccinations from the device, that a version 1 record is discarded, and that removing a dog removes its vaccinations from the saved copy. — 4a874ba
- [x] 3.8 `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 3. — 4a874ba

#### Manual

- [x] 3.9 The vaccinations screen, form and dialogs read naturally in Polish, and are comfortable on a phone-sized screen and usable with only a keyboard. — 4a874ba
- [x] 3.10 The five listed vaccine types and their Polish names match what the owner sees in their dogs' vaccination books. — 4a874ba

### Phase 4: Home Screen Alert and Documentation

#### Automated

- [x] 4.1 `npm run test:e2e` confirms the reminder window with a fixed device date of 1 March 2027: dates of 25 March, 31 March, 1 March and 20 February 2027 are shown, 1 April and 20 May 2027 are not, and only 20 February is overdue. — a5a7a7e
- [x] 4.2 `npm run test:e2e` confirms that a date of 20 May 2027 appears once the device date is 20 April 2027, including while offline. — a5a7a7e
- [x] 4.3 `npm run test:e2e` confirms the order by next date across several dogs, and that choosing an item opens that dog's vaccinations. — a5a7a7e
- [x] 4.4 `npm run test:e2e` confirms that recording a newer vaccination of the same type, or clearing the next date, removes an overdue item, and that removing the newer vaccination brings the item back. — a5a7a7e
- [x] 4.5 `npm run test:e2e` covers the PRD flow in one test: add a dog, add a vaccination, confirm the suggested date and see the reminder on the home screen. — a5a7a7e
- [x] 4.6 `npm run smoke`, `npm run test:access`, `npm run lint`, `npx astro check` and `npm run build` pass after Phase 4. — a5a7a7e

#### Manual

- [x] 4.7 With several dogs, one overdue and one upcoming date, the alert is understandable at a glance on a phone-sized screen. — a5a7a7e
- [x] 4.8 With no dates due, the short line does not suggest that the dogs are fully vaccinated. — a5a7a7e

### Phase 5: Approved Hosted Rollout

#### Automated

- [x] 5.1 Before the push, `npx supabase db push --dry-run --linked` lists the vaccinations migration as the only pending change; after it, `npx supabase migration list --linked` shows no pending migration. — 34bb603
- [x] 5.2 All local checks pass on the exact revision to be merged: `npm run lint`, `npx astro check`, `npm run build`, `npm run smoke`, `npm run test:access` and `npm run test:e2e`. — 34bb603

#### Manual

- [x] 5.3 After the hosted migration and before the merge, the current production app still lists and saves dogs. — 34bb603
- [x] 5.4 On preview, account A can add, edit and remove a vaccination and sees its reminder, and account B sees none of A's vaccinations. — 34bb603
- [x] 5.5 On an Android phone, the preview app shows the alert and vaccinations in airplane mode, blocks changes, refreshes on reconnection, and shows nothing after an offline sign-out. — 34bb603
- [x] 5.6 After the owner-approved merge, the production deployment matches the merged revision, dogs and vaccinations work with an owned account, and test data is removed. — 34bb603
