<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Manage a Dog Profile Implementation Plan

- **Plan**: context/changes/manage-dog-profile/plan.md
- **Scope**: Full plan (406d182..dc9451f)
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-23
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 1 warning, 6 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Rerun locally and passed: lint, type check, build, smoke, access (including the refusal of a non-local address), 57 browser tests, unchanged generated types, and the local migration list. Criterion 2.4 was checked with a one-off run of the build against an unreachable Supabase address: `/dashboard` and `/api/dogs` returned 503. A first smoke and access run failed with 500 for every request, probably because `astro check` ran at the same time as the dev server; both passed on a fresh server without code changes.

Phase 6 has no code. The hosted migration, preview, Android and production checks were confirmed by the owner and not repeated here. The squash commit also holds course files (`.claude/`, `CLAUDE.md`) that are not in the plan and do not affect the app.

## Findings

### F1 — A second open window can bring the old account's dogs back during an account switch

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Adherence
- **Location**: src/components/dogs/dog-sync.ts:208
- **Detail**: Submitting the sign-in form clears the saved dogs, but every other visible dashboard window then refreshes at once. Until the sign-in response replaces the cookies, that request still runs as account A, and its answer is saved because it started after the clear. Reproduced locally in two ways: A's dog was on the device again while B's sign-in was under way; and A's late answer replaced B's saved data, after which `/offline` showed A's dog to B. It needs two visible dashboard windows and a slow answer, but breaks Phase 4 item 4 and the F-01 contract. The test for criterion 4.5 aborts exactly this request (tests/e2e/sign-out.spec.ts:241).
- **Fix A ⭐ Recommended**: Mark a sign-in as under way when the form is submitted, refuse to save dogs while the mark is set, and let the next server-rendered page remove the mark and clear the device once more.
  - Strength: Covers both reproduced cases and every other trigger of a refresh, such as the retry timer; stays inside dog-cache.ts and the layout script.
  - Tradeoff: One more stored value. After an interrupted sign-in, dogs are not saved until a page loads from the server.
  - Confidence: HIGH — both orders were reproduced and each is blocked by one half of the fix.
  - Blind spot: The email confirmation page uses the same function and needs the same test.
- **Fix B**: Stop other windows from refreshing after a clear until the person returns to them.
  - Strength: A smaller change in one place.
  - Tradeoff: Returning to the old window during a slow sign-in still causes the problem, and a visible window shows "Wczytywanie…" until then.
  - Confidence: MEDIUM — narrows the gap without closing it.
  - Blind spot: Which events reliably mean "returned" for windows side by side.
- **Decision**: FIXED via Fix A

### F2 — An outdated tab can cancel another account's pending offline sign-out

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/dog-cache.ts:116
- **Detail**: `markSignOut` replaces a pending sign-out of a different account. If A signs out offline and someone then presses "Wyloguj się" in an old tab still rendered for B, the mark changes from A to B. Once connected, the server sees A but is asked about B, so it ends nothing and answers 204. A was told they were signed out, but their session still works. Traced by reading, not reproduced; the sequence is unusual.
- **Fix**: Never replace a pending sign-out of another account; keep it, clear the dogs and show the signed-out screen.
- **Decision**: FIXED — the outdated page also signs out its own account, once the pending sign-out is finished. The new test reproduced the problem first

### F3 — Email confirmation can report the wrong result during an outage

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/confirm.ts:64, src/pages/auth/confirm.astro:94
- **Detail**: Two cases, traced by reading. An outage or rate limit comes back as `error`, not an exception, so a valid link is called invalid (older than this change; sign-in already tells these apart in auth-errors.ts). And if the confirmation succeeds but the following `/dashboard` answers 503, which it can do since Phase 2, the page says the confirmation failed.
- **Fix**: Redirect to `status=unavailable` for retryable errors and 429, and follow a same-origin redirect whatever the status of the page it leads to.
- **Decision**: FIXED

### F4 — No saved test covers an unreachable Supabase

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: src/lib/auth-state.ts:20
- **Detail**: Criterion 2.4 is listed as automated, but no committed test points the app at an unreachable Supabase; the 503s in the browser tests are simulated in front of the app. It holds today. If a library update made an outage look like a sign-out, users would be sent to sign-in and their saved dogs erased, with every suite still passing.
- **Fix**: Add a check that serves the build with an unreachable local Supabase address and expects 503 from `/dashboard` and `/api/dogs`.
  - Strength: Protects the behavior that decides whether saved dogs are erased.
  - Tradeoff: Starts a second local server, which adds a few seconds to the browser tests.
  - Confidence: HIGH — the same check worked as a one-off run in this review.
  - Blind spot: Covers a refused connection, not every kind of outage.
- **Decision**: FIXED — tests/e2e/outage.spec.ts

### F5 — The offline bar can disturb screen reader and keyboard users

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/dogs/DogsApp.tsx:124
- **Detail**: The retry button is inside `role="status"`, and its text changes with each automatic check, every 30 seconds, so a screen reader may read the bar again each time. When a manual retry succeeds, the focused button disappears and keyboard focus is lost. Not tested with a screen reader.
- **Fix**: Keep only the text in the status region, and move focus to the heading after a successful manual retry.
- **Decision**: FIXED

### F6 — A late answer in another tab can save outdated dogs

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/dog-cache.ts:93
- **Detail**: If one tab reads the list just before another tab removes a dog, and its answer arrives after the removal was saved, the removed dog is saved again with a newer time. Only the offline copy is affected, for the same account, and the next successful check repairs it. Traced by reading.
- **Fix**: Save the time each request started and do not replace a copy from a later request.
- **Decision**: ACCEPTED — affects only the offline copy of the same account, and the next successful check repairs it

### F7 — Two small leftovers of the phase 5 fixes

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/service-worker/sw.js:22, README.md:154, src/pages/offline.astro:2
- **Detail**: The check that `/offline` belongs to the current build also accepts a page that names no build files at all. And the README route table and a comment still say that `/offline` replaces any page, although it now replaces only `/dashboard`.
- **Fix**: Require at least one build file in the page, and correct both sentences.
- **Decision**: FIXED
