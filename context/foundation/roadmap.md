---
project: Pet Health PWA
version: 1
status: draft
created: 2026-12-16
updated: 2026-12-26
prd_version: 1
main_goal: speed
top_blocker: capacity
milestone_id: first-usable-vaccination-workflow
milestone_seq: 1
milestone_status: open
---

# Roadmap: Pet Health PWA

> Derived from `context/foundation/prd.md` (v1) + auto-researched codebase baseline.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Slices below are listed in dependency order. The "At a glance" table is the index.

## Milestone

**M-01: First usable vaccination workflow** — Status: open

- **Intent:** Deliver a private pet-care PWA where a user can access an account, install it from a smartphone browser, manage a dog's profile, record a vaccination and see its upcoming reminder, then share a selected dog with another user.
- **Source materials:** `context/foundation/prd.md` (v1)
- **Done when:** F-01 and every S-01 through S-04 below are `done`.
- **Scope anchors:** FR-001–FR-005, US-01–US-03, and the PRD's PWA, privacy, and offline requirements.

## Vision recap

Owners of several dogs can lose track of paper documents and appointments, mix information between animals, and forget medication or doses. The app centralizes dog and vaccination information and suggests the next vaccination date, reducing scattered records and missed reminders.

## North star

Here, "north star" means the smallest end-to-end user flow that proves the product delivers its central value; it is placed as early as its prerequisites allow because the rest matters only if this flow works.

**S-03: Record a vaccination and see its reminder** — This is the PRD's primary success criterion and the fastest direct proof that the app prevents missed vaccination dates.

## At a glance

| ID   | Change ID                        | Outcome (user can …)                                                | Prerequisites    | PRD refs                                                            | Status   |
| ---- | -------------------------------- | ------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------- | -------- |
| F-01 | pet-data-access-offline-contract | (foundation) establish minimal privacy and offline expectations     | —                | Access Control; NFRs: privacy, offline                              | done     |
| S-01 | complete-account-access          | register and sign in to a protected home                            | —                | US-01, FR-001                                                       | done     |
| S-02 | manage-dog-profile               | manage a private dog profile in an installable, offline-capable PWA | F-01, S-01       | US-02, FR-002, NFRs: PWA installability, privacy, offline data/sync | done     |
| S-03 | record-vaccination-reminder      | record a vaccination and see its upcoming reminder                  | F-01, S-02       | US-03, FR-003, FR-004, Business Logic                               | done     |
| S-04 | share-dog-access                 | invite another user to a selected dog                               | F-01, S-01, S-02 | FR-005, Access Control                                              | blocked  |

## Streams

Navigation aid — groups items that share a Prerequisites chain. Canonical ordering still lives in the dependency graph below; this table is the proposed reading order across parallel tracks.

| Stream | Theme                | Chain                    | Note                                                                                          |
| ------ | -------------------- | ------------------------ | --------------------------------------------------------------------------------------------- |
| A      | Private care records | `F-01` → `S-02` → `S-03` | Prioritizes the selected vaccination-reminder proof point.                                    |
| B      | Account and sharing  | `S-01` → `S-04`          | `S-04` also joins Stream A at `S-02`; cached-data revocation behavior must be resolved first. |

## Baseline

What's already in place in the codebase as of `2026-12-16` (auto-researched + user-confirmed). Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** present — Astro/React/Tailwind and existing auth/dashboard pages; the pet-care UI is not implemented (`package.json`, `src/pages/`).
- **Backend / API:** present — Astro server output and auth API routes (`astro.config.mjs`, `src/pages/api/auth/`).
- **Data:** partial — Supabase client and local setup exist, but there are no app tables, migrations, or seeds (`src/lib/supabase.ts`, `supabase/config.toml`).
- **Auth:** present — Supabase SSR sessions and protected `/dashboard` route exist (`src/lib/supabase.ts`, `src/middleware.ts`); the deployment plan notes signup confirmation is not yet complete, which S-01 covers.
- **Deploy / infra:** present — Cloudflare Workers configuration and deployment documentation exist (`wrangler.jsonc`, `context/deployment/deploy-plan.md`).
- **Observability:** partial — Workers observability is enabled, but there is no app-level logging/error-tracking/metrics integration (`wrangler.jsonc`).

## Foundations

### F-01: Minimal pet-data privacy and offline contract

- **Outcome:** (foundation) the first pet-data slices have an explicit owner-access boundary and offline availability/reconnect-sync acceptance checks, without prebuilding pet storage.
- **Change ID:** pet-data-access-offline-contract
- **PRD refs:** Access Control; NFRs: privacy, offline
- **Unlocks:** S-02 private dog profiles, S-03 private vaccination data and offline behavior, and the security-verification path for S-04
- **Prerequisites:** —
- **Parallel with:** S-01
- **Blockers:** —
- **Unknowns:** —
- **Risk:** If access boundaries and local-sync behavior remain implicit, the first data slice may store records unsafely or require rework; keep this to a minimal contract that the vertical slices verify.
- **Status:** done

## Slices

### S-01: Complete account access

- **Outcome:** User can register by email, sign in, and reach a protected home.
- **Change ID:** complete-account-access
- **PRD refs:** US-01, FR-001
- **Prerequisites:** —
- **Parallel with:** F-01
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The auth scaffold exists, but the deployment plan identifies signup confirmation as incomplete; verify the complete registration path before pet data depends on it.
- **Status:** done

### S-02: Manage a dog profile

- **Outcome:** User can create, view, edit, and remove a private dog profile in an installable PWA, with profile data available offline and synchronized after reconnection.
- **Change ID:** manage-dog-profile
- **PRD refs:** US-02, FR-002, NFRs: PWA installability, privacy, offline data/sync
- **Prerequisites:** F-01, S-01
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Keep this slice focused on dog profiles while establishing the first real offline data path; vaccination and sharing behavior remain in their own slices.
- **Status:** done

### S-03: Record a vaccination and see its reminder

- **Outcome:** User can add, edit, and remove a dog's vaccination, confirm or adjust the suggested next date, and see an upcoming-vaccination alert on the home screen.
- **Change ID:** record-vaccination-reminder
- **PRD refs:** US-03, FR-003, FR-004, Business Logic
- **Prerequisites:** F-01, S-02
- **Parallel with:** S-04
- **Blockers:** —
- **Unknowns:**
  - Which vaccine types and intervals should be supported at launch? — Owner: user. Block: no (the PRD allows starting with a default 12-month interval).
  - Do any vaccines require intervals other than 12 months? — Owner: user. Block: no (the PRD says this can wait if it is not critical).
- **Risk:** This is the primary success flow; keep the recommendation user-adjustable and surface only upcoming vaccinations, as scoped by the PRD.
- **Status:** done

### S-04: Share access to a dog

- **Outcome:** User can invite another account to access a selected dog without exposing other animals' records.
- **Change ID:** share-dog-access
- **PRD refs:** FR-005, Access Control
- **Prerequisites:** F-01, S-01, S-02
- **Parallel with:** S-03
- **Blockers:** —
- **Unknowns:**
  - What should happen to an invited user's locally cached dog data if the owner revokes access while that user is offline? — Owner: user. Block: yes.
- **Risk:** A revoked invitee could retain access to cached data; settle the privacy behavior before planning this slice.
- **Status:** blocked

## Backlog Handoff

| Roadmap ID | Change ID                        | Suggested issue title                        | Ready for `/10x-plan` | Notes                                                        |
| ---------- | -------------------------------- | -------------------------------------------- | --------------------- | ------------------------------------------------------------ |
| F-01       | pet-data-access-offline-contract | Define private offline pet-data expectations | yes                   | Unlocks S-02 and the north-star path through S-03.           |
| S-01       | complete-account-access          | Complete registration and sign-in            | yes                   | Auth scaffold exists; signup confirmation remains to verify. |
| S-02       | manage-dog-profile               | Manage a dog profile offline in the PWA      | no                    | Requires F-01 and S-01.                                      |
| S-03       | record-vaccination-reminder      | Record vaccinations and show due reminders   | no                    | Requires S-02; vaccine schedule questions are non-blocking.  |
| S-04       | share-dog-access                 | Invite a caregiver to a selected dog         | no                    | Blocked on cached-data revocation behavior.                  |

## Open Roadmap Questions

1. **Jakie typy szczepień i jakie są ich interwały?** — Konkretny harmonogram weterynaryjny do zaimplementowania w regule biznesowej (np. wścieklizna = 12 miesięcy, podstawowe = 12 miesięcy). Owner: użytkownik. Block: nie (MVP może zacząć od domyślnego interwału 12 miesięcy). _(What vaccine types and intervals should be supported at launch? The PRD permits starting with a default 12-month interval.)_
2. **Czy są szczepienia z innym interwałem niż 12 miesięcy?** — Np. 6 miesięcy, 3 lata. Owner: użytkownik. Block: nie (może poczekać na v2, jeśli nie są krytyczne). _(Do any vaccines require an interval other than 12 months? The PRD says this can wait if it is not critical.)_

## Parked

- **Push notifications** — Why parked: the PRD explicitly defers them to v2; the MVP uses in-app upcoming-vaccination alerts.
- **Veterinary appointments** — Why parked: the PRD scopes the MVP to vaccinations; appointments are a separate v2 module.
- **Medication and dosage tracking** — Why parked: explicitly out of MVP scope in the PRD.
- **Full vaccination history** — Why parked: the PRD limits the MVP to upcoming vaccinations; past records can be revisited in v2.
- **Photos and documents** — Why parked: explicitly out of MVP scope in the PRD.

## Milestone History

## Done

- **F-01: (foundation) establish minimal privacy and offline expectations** — Archived 2026-12-18 → `context/archive/2026-12-17-pet-data-access-offline-contract/`. Lesson: —.
- **S-01: User can register by email, sign in, and reach a protected home.** — Archived 2026-12-18 → `context/archive/2026-12-18-complete-account-access/`. Lesson: —.
- **S-02: User can create, view, edit, and remove a private dog profile in an installable PWA, with profile data available offline and synchronized after reconnection.** — Archived 2026-12-23 → `context/archive/2026-12-23-manage-dog-profile/`. Lesson: —.
- **S-03: User can add, edit, and remove a dog's vaccination, confirm or adjust the suggested next date, and see an upcoming-vaccination alert on the home screen.** — Archived 2026-12-26 → `context/archive/2026-12-23-record-vaccination-reminder/`. Lesson: —.
