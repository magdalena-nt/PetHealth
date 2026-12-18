<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Complete Account Access Implementation Plan

- **Plan**: `context/changes/complete-account-access/plan.md`
- **Scope**: Phase 1 of 2 — uncommitted working-tree changes against `HEAD` (`108c05f`)
- **Reviewed phases**: 1
- **Date**: 2026-12-18
- **Verdict**: NEEDS ATTENTION (initial review; see triage decisions below)
- **Findings**: 0 critical, 1 warning, 2 observations

## Initial Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | FAIL |

The sign-in handler now redirects successful requests to `/dashboard`, consistent with email confirmation. Failure handling still returns to `/auth/signin`, and dashboard protection is unchanged. The smoke test asserts the new destination and still checks that an authenticated session can load the dashboard. Phase 2 was not reviewed. The plan records 0 of 6 criteria checked, including 0 of 3 for Phase 1; this review does not change progress or status.

## Verification

| Check | Result |
|-------|--------|
| `npm run lint` | Initially FAIL — 2 TypeScript project-service parse errors in `.junie/skills/10x-plan/scripts/metadata-guard*.mjs`. PASS after the config-only fix in F1. |
| `npx --no-install astro check` | PASS — 32 files, 0 errors, 0 warnings, 0 hints. |
| `npm run build` | PASS — sitemap generation was skipped because `site` is not configured. |
| Targeted ESLint and `git diff --check` | PASS — both changed implementation files passed lint; no whitespace errors. |
| `npm run smoke` | Prior implementation run: all 8 checks passed on local Supabase. Not rerun in this review: a local app listener and Supabase were present, but the running app's backend binding was not independently verified. A loopback app URL alone does not establish that the account-creating test is safe to run. |
| Redirect fixture after F3 | PASS — the smoke script accepted relative and absolute same-origin `/dashboard` redirects and rejected a lookalike path, a cross-origin URL, an empty Location, and a malformed URL. No Supabase accounts were created. |
| Manual browser check | PENDING — Phase 1 item 1.3 is unchecked. The prior HTTP checks do not substitute for a visible browser sign-in. |

## Findings

### F1 — Repository-wide lint blocks Phase 1 completion

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: `eslint.config.js:16–22,73–78`; `context/changes/complete-account-access/plan.md:69`
- **Detail**: The required gate fails because TypeScript's project service cannot resolve two existing planning scripts. Lint passes for both Phase 1 files, but that does not satisfy the plan's repository-wide gate.
- **Fix**: Resolve lint coverage for the planning scripts in a separate tooling change, keeping the intended checks on those files, then rerun `npm run lint`.
  - Strength: Unblocks the actual gate without expanding the auth patch or bypassing checks.
  - Tradeoff: The prior attempt to add the scripts to the TypeScript project exposed additional lint errors; resolving them may require more than a config change.
  - Confidence: HIGH that this is the failing gate; the lint command reports only the two planning-script errors.
  - Blind spot: This review did not test a tooling fix.
- **Decision**: FIXED — approved config-only exception in `eslint.config.js`; the two files retain syntax-based JavaScript lint checks, with type-aware and Prettier rules disabled for these files only. No skill files changed. Repository-wide lint passed. The supplementary Node guard suite passed 16 of 18 tests; both remaining tests failed at fixture setup because Windows denied symlink creation (`EPERM`).

### F2 — Roadmap status edit is outside the auth patch

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: `context/foundation/roadmap.md:45,97`
- **Detail**: The working tree changes S-01 from `ready` to `planning` in two places. The Phase 1 contract lists only the sign-in handler and smoke script. The diff does not establish who made the roadmap edit or when.
- **Fix**: Keep the roadmap edit separate from the Phase 1 commit; do not discard it as part of this review.
- **Decision**: ACCEPTED — the owner considers the existing roadmap edit part of this change. No additional roadmap edits were made or staged.

### F3 — Smoke assertion accepts redirect prefixes

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: `scripts/smoke.mjs:51–56`
- **Detail**: The existing redirect matcher uses a prefix. With the new expected value, a redirect to `/dashboard-old` could satisfy the matcher, even though the subsequent request explicitly loads `/dashboard`. The code redirects correctly now; this is a gap in regression coverage, not a runtime defect.
- **Fix**: For successful sign-in, resolve the `Location` header against the local base URL and compare the same-origin pathname to `/dashboard` exactly.
- **Decision**: FIXED — `scripts/smoke.mjs` now checks the exact same-origin pathname for successful sign-in only. The pre-fix fixture reproduced the false pass; the post-fix fixture and repository-wide lint passed.