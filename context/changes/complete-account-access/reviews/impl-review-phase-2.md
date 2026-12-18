<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Complete Account Access Implementation Plan

- **Plan**: `context/changes/complete-account-access/plan.md`
- **Scope**: Phase 2 of 2 — static review of the working tree against `HEAD` (`108c05f`), including the untracked Worker entry point
- **Reviewed phases**: 2
- **Date**: 2026-12-18
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | PASS |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | WARNING |

## Verification

- Phase 2 specifies no automated commands. `git diff --check HEAD` passed for tracked changes. No live requests, build, deployment, or account creation were performed in this review.
- The confirmation page and POST handler predate this change (`8624de5`) and are unchanged. Static inspection shows the page does not verify the token on GET, the POST handler verifies it via Supabase and redirects successful confirmation to `/dashboard`, and the page and handler set `no-store` and `no-referrer`. This is not end-to-end evidence.
- **2.1 — Pending:** local inbox delivery, opening the link without consuming the token, and explicit confirmation establishing the dashboard session were not observed.
- **2.2 — Pending:** malformed, expired and reused token outcomes and response safeguards were not observed. The added smoke checks cover a local Worker origin rejection and a same-origin missing-token response; they do not cover the full lifecycle and were not run in this review.
- **2.3 — Pending:** dashboard access denial after sign-out was not observed for a confirmation-enabled session. The checked-in local default is still `enable_confirmations = false` (`supabase/config.toml:209`); that does not establish that a running stack was restored after testing.
- Canonical progress remains **0/6 overall, 0/3 for Phase 2**. Phase 1's prerequisite human landing/access check (1.3) is also unchecked. This review does not advance the plan checkboxes.

## Findings

### F1 — Verification-only phase changes the deployed Worker entry point

- **Severity**: ⚠️ WARNING
- **Impact**: 🔬 HIGH — architectural stakes; think carefully before deciding
- **Dimension**: Scope Discipline
- **Location**: `wrangler.jsonc:4`, `src/worker.ts:18`, `context/changes/complete-account-access/plan.md:28–34,77–89`
- **Detail**: Phase 2 is for local verification and excludes production deployment configuration changes. The Wrangler edit changes the default Worker entry point from the Astro adapter to a repository wrapper, which was untracked at review time. The adapter honors the override, so this is not merely a local test setting. The wrapper is intended to preserve confirmation headers on a narrowly matched POST rejection; the built Worker and the full response-header contract were not verified in this review. No hosted change was observed or made during review.
- **Fix A ⭐ Recommended**: Keep the shared Wrangler entry point unchanged for this phase and review the wrapper as a separate deployment change.
  - Strength: Keeps the local evidence-gathering phase separate from release configuration and lets the wrapper be reviewed against its actual runtime contract.
  - Tradeoff: Any confirmed Worker-level header gap remains open until the separate fix is approved and validated.
  - Confidence: HIGH — the adapter honors a user-supplied entry point, and the plan excludes production configuration changes.
  - Blind spot: No fresh Worker build or local runtime check was performed.
- **Fix B**: Obtain explicit approval to expand the change, then validate the built Worker and confirmation-response headers locally before considering any deployment.
  - Strength: Keeps the header fix and its verification together if the Worker behavior is required for this change.
  - Tradeoff: Expands a verification-only phase into a deployment-facing change and requires review against the deployment safeguards.
  - Confidence: MED — the wrapper delegates to Astro, but the generated Worker and its behavior were not verified.
  - Blind spot: No fresh build or runtime verification across supported confirmation paths.
- **Decision**: PENDING

### F2 — Confirmation-enabled lifecycle still lacks recorded verification

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: `context/changes/complete-account-access/plan.md:75,138–146`
- **Detail**: All three Phase 2 manual items and the preceding Phase 1 human checkpoint are unchecked. Static inspection and the confirmation-disabled smoke workflow do not establish inbox delivery, successful session creation from the email link, real expired/reused-token outcomes, or post-sign-out denial after verified signup.
- **Fix**: Record the Phase 1 human sign-off, then complete and record the Phase 2 walkthrough on a verified local-only stack and restore the confirmation-disabled baseline.
  - Strength: Produces evidence for the actual account lifecycle and restoration requirement without touching hosted data.
  - Tradeoff: Requires a disposable local account, confirmation-enabled local services, and manual verification.
  - Confidence: HIGH — the canonical checklist records no completion for these steps.
  - Blind spot: An earlier walkthrough may have occurred without being recorded; no independent evidence was available.
- **Decision**: PENDING

### F3 — Smoke workflow expanded beyond the planned redirect assertion

- **Severity**: ℹ️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: `scripts/smoke.mjs:6,53`, `README.md:210`
- **Detail**: The new header-only mode and default recovery assertion are useful supplementary checks, but Phase 1 planned only the redirect assertion and Phase 2 planned a manual walkthrough. The new checks do not substitute for that walkthrough.
- **Fix**: Keep the supplementary checks with the separately reviewed Worker work, or explicitly record their accepted scope if they stay.
- **Decision**: PENDING