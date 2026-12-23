<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Manage a Dog Profile Implementation Plan

- **Plan**: context/changes/manage-dog-profile/plan.md
- **Scope**: Phase 5 of 6 (commit 25e3641)
- **Reviewed phases**: 5
- **Date**: 2026-12-23
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 6 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

All automated criteria were rerun on 25e3641 and passed: build with an identical asset list, 51 browser tests, smoke, access, lint, type check. The owner confirmed the manual criteria 5.7 and 5.8.

## Findings

### F1 — The offline page can replace the sign-in page and cause an endless redirect loop

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/service-worker/sw.js:59
- **Detail**: Every page navigation falls back to /offline, as the plan asks. The stored page checks /api/dogs, and a 401 sends the browser to /auth/signin. If that page returns a 5xx or takes over 5 seconds while the API still answers, /offline replaces it and the cycle repeats without delay. Reproduced with a 503: 205 requests for /auth/signin in 5 seconds. By reading only: an /auth/confirm link opened on a poor connection shows "nie ma zapisanych psów", and its retry leads to sign-in, away from the unconfirmed link. The gap is in the plan, not drift from it.
- **Fix A ⭐ Recommended**: Use the offline page only for /dashboard and leave all other navigations to the browser.
  - Strength: Makes the loop impossible and keeps confirmation links and sign-in errors; the installed app starts at /dashboard, the only page with saved dogs.
  - Tradeoff: Without a connection, other addresses such as / show the browser's own error page. Narrows the plan's "page navigations", so the plan needs a note.
  - Confidence: HIGH — the loop was reproduced and needs the fallback at /auth/signin.
  - Blind spot: How often people open / instead of the installed app while offline.
- **Fix B**: Elsewhere, use /offline only when the network fails outright, and make retry there reload the page.
  - Strength: Any address of the app still opens offline.
  - Tradeoff: More code paths and tests; the stored page must behave differently depending on its address.
  - Confidence: MEDIUM — closes the 5xx and slow cases, but a connection that keeps dropping could still move between the two pages.
  - Blind spot: Behavior on unstable mobile connections.
- **Decision**: FIXED via Fix A; noted in the plan addendum

### F2 — A future change of the saved format would let an old offline page erase the dogs

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/dog-cache.ts:78
- **Detail**: readSavedDogs() removes any record it does not understand. After a release that raises FORMAT_VERSION, a new page can save a newer record while the old service worker still serves its old /offline, which would then delete it. It cannot happen today, with only version 1, but devices keep the code stored now, so the fix has to ship before the first format change.
- **Fix**: When the record's version is higher than the code knows, return null without removing it. Sign-out still clears it.
- **Decision**: FIXED

### F3 — The stored /offline page is not checked when it is saved

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/service-worker/sw.js:9
- **Detail**: Any 2xx answer is stored until the next build. If the Supabase secrets are missing at that moment, the "not configured" banner is stored with it, which the plan wanted to avoid. If /offline comes from another build during a deployment, it refers to files that are not stored and does not start.
- **Fix**: Reject the install unless every /_astro/ file named in /offline is in BUILD.assets, and return 503 from offline.astro when configuration is missing.
  - Strength: A rejected install is retried later by the browser, so bad copies repair themselves.
  - Tradeoff: A few more lines in the worker that need a test.
  - Confidence: HIGH — follows from addAll() checking only the status.
  - Blind spot: How long a Cloudflare deployment serves two versions.
- **Decision**: FIXED

### F4 — Activation can delete the files of a newer version that is still installing

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/service-worker/sw.js:17
- **Detail**: removeOlderBuilds() deletes every storage but its own. With two deployments close together and the last tab closed at the wrong moment, the newest version ends up without files, and offline opening fails until the next build. Saved dogs are unaffected. Rare; found by reading.
- **Fix**: On activation, after the clean-up, store the build again if its /offline is missing, without failing when offline.
- **Decision**: FIXED differently — activation leaves stored files alone while a newer version is installing or waiting, instead of downloading again

### F5 — A storage error in the service worker breaks pages the network could serve

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/service-worker/sw.js:24
- **Detail**: Missing storage is handled, but if caches.open() or match() throws, all scripts and styles fail even with a connection.
- **Fix**: Make findStored() return undefined on an error, so that the network is used.
- **Decision**: FIXED

### F6 — "Connect and sign in" can be shown to someone who is online and signed in

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/dogs/DogsApp.tsx:129
- **Detail**: During a server outage /offline replaces the page saying "Nie wylogowaliśmy Cię". With nothing saved on the device, the person is told to connect and sign in, although neither is the problem. It recovers on the next successful check. The wording follows the plan and the owner's request.
- **Fix**: Soften the text, for example "Sprawdź połączenie z internetem i spróbuj ponownie. Jeśli nie jesteś zalogowany(-a), zaloguj się, gdy połączenie wróci."
  - Strength: True in both situations.
  - Tradeoff: Less direct for the common case of having no connection.
  - Confidence: MEDIUM — the situation is confirmed, the best wording is a matter of taste.
  - Blind spot: None significant.
- **Decision**: FIXED

### F7 — The install card can offer an app that was just installed

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/dogs/install-offer.ts:39
- **Detail**: "appinstalled" is heard only while the card's component is mounted. Someone who installs from Chrome's menu while the add or edit form is open returns to a card that still offers installation. Separately, after cancelling Chrome's own dialog the card may come back; the plan does not say whether that counts as dismissal.
- **Fix**: Listen for "appinstalled" once at module level in install-offer.ts instead of on mount.
- **Decision**: FIXED

### F8 — Two outdated statements in the documentation

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: README.md:141, AGENTS.md:49
- **Detail**: README names the button "Confirm email", which is now "Potwierdź adres e-mail". AGENTS.md says only one commit exists and no convention is established; there are 24, using Conventional Commits. Both predate this phase.
- **Fix**: Correct both lines.
- **Decision**: FIXED
