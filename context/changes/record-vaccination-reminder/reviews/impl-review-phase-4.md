<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Record a Vaccination and Its Reminder

- **Plan**: context/changes/record-vaccination-reminder/plan.md
- **Scope**: Phase 4 of 5 (commit a5a7a7e, diff 4a874ba..a5a7a7e)
- **Reviewed phases**: 4
- **Date**: 2026-12-26
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 5 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Checks run in this review

All against local services, on a5a7a7e plus the uncommitted SHAs in plan.md.

| Check                                   | Result                                                 |
| --------------------------------------- | ------------------------------------------------------ |
| `npm run smoke`                         | Pass, with the dev server on 127.0.0.1 (see F5)        |
| `npm run test:access` with `BASE_URL`   | Pass                                                   |
| `npm run lint`                          | Pass                                                   |
| `npx astro check`                       | Pass: 0 errors, 0 warnings, 0 hints                    |
| `npm run test:e2e` (includes the build) | Pass: 93 tests, including all 6 in `reminders.spec.ts` |
| Manual checks 4.7 and 4.8               | Confirmed by the owner; not repeated here              |

Known before the review and not counted as findings: the last reminder tie-break, by id, has no test; "Wróć do psów" returns the focus to the dog's card, not to the alert item.

## Findings

### F1 — The "nothing due" line can contradict an older entry

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/vaccinations/UpcomingVaccinations.tsx:25
- **Detail**: The line says that none of the saved dates fall within the next 30 days, but the rules look only at entries that count. After an early vaccination, the replaced entry still has its next date, possibly within 30 days, and "Starsze wpisy" shows it. Example: due 20 March, vaccinated again on 1 March. The home screen then says that no saved date is near, while the dog's screen lists 20 March. The reminder logic is correct; only the wording is too broad. The plan asked for "no saved dates", so this is not drift.
- **Fix**: Say "Żadna z aktualnych dat szczepień…" instead of "Żadna z zapisanych dat szczepień…", also in the `nothingDue` locator in tests/e2e/reminders.spec.ts. The owner should confirm the wording, since 4.8 approved the current text.
- **Decision**: FIXED — "aktualnych" in the component and the test locator; wording approved by the owner

### F2 — The live-region test misses the most likely regression

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: tests/e2e/reminders.spec.ts:66
- **Detail**: `.filter({ has: section(page) })` matches only live regions that contain the section. An `aria-live` added to the section itself, or inside it, would still pass. The current component is correct, and no numbered criterion claims this check.
- **Fix**: Also assert that the section has no `aria-live` attribute and contains no `[aria-live], [role=status], [role=alert]` elements.
- **Decision**: FIXED — both assertions added; the test fails when `aria-live` is put on the section

### F3 — No reminder test separates the local date from the UTC date

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: tests/e2e/reminders.spec.ts:33
- **Detail**: `setDate` always uses 12:00 UTC, when Warsaw and UTC have the same date. The tests would still pass if "today" came from UTC. The code correctly uses the local date (src/components/dogs/dates.ts:9), which the plan lists as a critical detail.
- **Fix**: Add one case just after midnight in Warsaw, for example 2027-02-28T23:30:00Z, expecting a date of 1 March to read "dzisiaj".
- **Decision**: FIXED — new test at 00:30 in Warsaw; it fails when "today" is taken from UTC

### F4 — The alert keeps yesterday's status if the app stays open past midnight

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/vaccinations/UpcomingVaccinations.tsx:19
- **Detail**: The date is read at each render, as the plan says. While online, nothing schedules a render when the day changes, because `DogSync` stops its timer after a successful check. A page left visible and untouched overnight can still say "dzisiaj" the next morning. Returning to the app, reconnecting or any action corrects it. "Po terminie" on the dog's screen has the same limit.
- **Fix**: Accept it; the case is rare and corrects itself. If it ever matters, a single timer to the next local midnight in `DogsScreen` would cover both screens.
- **Decision**: ACCEPTED — rare, corrects itself, and matches the plan

### F5 — The README smoke address does not match where the dev server listens

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: README.md:201, README.md:261, README.md:291
- **Detail**: Older than Phase 4. The README pairs plain `npm run dev` with `BASE_URL=http://127.0.0.1:4321`. On this computer that server listened only on `[::1]:4321`, so 127.0.0.1 would not reach it. With `http://localhost:4321`, smoke failed one step (403 instead of 303), because the local `APP_ORIGIN` is `http://127.0.0.1:4321`. Everything passed after starting the server with `npm run dev -- --host 127.0.0.1`. Step 5.2 repeats these checks, so the same confusion is likely there.
- **Fix**: Use `npm run dev -- --host 127.0.0.1` in the README sections that set `BASE_URL` to 127.0.0.1.
- **Decision**: FIXED — README uses `npm run dev -- --host 127.0.0.1` before these checks
