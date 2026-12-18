# Complete Account Access Implementation Plan

## Overview

Complete S-01 by making successful email/password sign-in land on the existing protected dashboard and verifying the account lifecycle, including the existing verified-email confirmation flow. Keep dog-profile creation out of this slice and defer it to S-02, as agreed during planning.

## Current State Analysis

The account flow is substantially present. `src/pages/api/auth/signup.ts` sends signup confirmation to the configured `/auth/confirm` origin and then directs the user to the inbox page. The confirmation page requires an explicit user click; its POST handler checks the trusted origin, validates the form token, verifies it through the SSR Supabase client, and redirects successful confirmation to `/dashboard` (`src/pages/auth/confirm.astro:6-35`, `src/pages/api/auth/confirm.ts:12-71`). The middleware protects `/dashboard` using the current Supabase user (`src/middleware.ts:4-20`).

The remaining route mismatch is that successful password sign-in redirects to the public `/` page instead of the protected `/dashboard` (`src/pages/api/auth/signin.ts:13-19`; `src/pages/index.astro:1-8`). The existing local HTTP smoke script expects that public-root redirect (`scripts/smoke.mjs:38-58`) and should be updated with the route contract. The dashboard is currently a generic authenticated landing page (`src/pages/dashboard.astro:7-24`); dog creation and its empty-state action belong to S-02 under the scope decision for this plan.

The repository has no unit-test framework configured; its dependency-free auth smoke test is intended for a local server and local Supabase only (`README.md:194-210`). Local email confirmation is disabled for that baseline and can be enabled separately for manual confirmation testing (`supabase/config.toml:202-219`, `README.md:121-125`). Do not run account-creating smoke tests against the shared hosted Supabase project or a public Worker.

The roadmap and a sentence in the deployment plan describe confirmation handling as incomplete (`context/foundation/roadmap.md:96`, `context/deployment/deploy-plan.md:72`), but the current source already contains the confirmation page and POST handler cited above. Use the current source as the implementation baseline; this plan does not recreate that existing flow.

## Desired End State

A user who successfully signs in with email and password reaches `/dashboard`, and an unauthenticated visitor remains unable to access it. Signup continues to require the existing explicit email-confirmation action before the user reaches the authenticated dashboard. S-01 ends at account access; creating a first dog remains part of S-02.

### Key Discoveries:

- The roadmap defines S-01 as email registration, sign-in, and a protected home (`context/foundation/roadmap.md:87-97`); PRD US-01 additionally mentions a first-dog action (`context/foundation/prd.md:52-56`), which this plan explicitly defers to S-02.
- Successful sign-in currently redirects to `/`, while the protected destination is `/dashboard` (`src/pages/api/auth/signin.ts:13-19`, `src/middleware.ts:4-20`).
- The existing confirmation path uses a trusted configured origin, an explicit confirmation button, token-hash verification, and non-cacheable/no-referrer responses (`src/lib/app-origin.ts:3-22`, `src/pages/auth/confirm.astro:6-35`, `src/pages/api/auth/confirm.ts:7-71`).
- `scripts/smoke.mjs:38-58` covers the local confirmation-disabled signup/sign-in/session flow and must be kept local because it creates accounts (`README.md:194-210`).

## What We're NOT Doing

- Creating dog profiles, adding dog tables or storage, or providing a first-dog action; those belong to S-02. The PRD's first-dog step is therefore not complete until S-02 is delivered.
- Adding OAuth, password recovery, MFA, or other account capabilities not required by S-01's email/password flow.
- Rebuilding the existing email-confirmation page or handler absent a newly discovered defect.
- Changing hosted Supabase settings, SMTP credentials, Cloudflare secrets, production deployment configuration, or shared hosted user data. Hosted verification remains subject to the separate owner-approval safeguards.
- Adding a new test framework; use the existing smoke script and the documented local confirmation workflow.

## Implementation Approach

Preserve the existing Supabase SSR session and verified-email flow. Change the successful password-sign-in destination to the existing protected dashboard and update the smoke script's expected redirect. Then verify the confirmation-enabled flow against local Supabase and its local inbox, while keeping the confirmation-disabled smoke baseline available and restoring local configuration after the manual confirmation checks.

## Phase 1: Align the Protected Landing Flow

### Overview

Make the successful sign-in route match S-01's protected-home outcome and keep the existing HTTP smoke test aligned with that route contract.

### Changes Required:

#### 1. Successful sign-in destination

**File**: `src/pages/api/auth/signin.ts`

**Intent**: Send users who successfully authenticate to the protected dashboard rather than the public starter page.

**Contract**: A successful `POST /api/auth/signin` redirects to `/dashboard`; existing sign-in failure handling remains on the sign-in page.

#### 2. Local smoke-test expectation

**File**: `scripts/smoke.mjs`

**Intent**: Make the existing end-to-end smoke check guard the protected landing route selected for S-01.

**Contract**: The successful sign-in step expects `/dashboard`; keep this account-creating script restricted to the local server and local Supabase project.

### Success Criteria:

#### Automated Verification:

- `npm run smoke` passes against local Supabase with email confirmation disabled, including signup, successful sign-in to `/dashboard`, authenticated dashboard access, sign-out, and post-sign-out access denial.
- `npm run lint`, `npx astro check`, and `npm run build` pass on the changed worktree.

#### Manual Verification:

- A valid local email/password sign-in visibly lands on `/dashboard`, and a direct anonymous request to `/dashboard` redirects to `/auth/signin`.

**Implementation Note**: After this phase's automated checks pass, pause for human confirmation that the manual landing and access checks succeeded before starting the confirmation-enabled verification phase.

## Phase 2: Verify the Account Lifecycle and Confirmation Safeguards

### Overview

Verify the existing verified-email path and protected session behavior using the local Supabase stack and local inbox. This phase validates the current implementation; it does not add a second confirmation mechanism or change hosted authentication settings.

### Success Criteria:

#### Manual Verification:

- With local email confirmation enabled, signup sends a message to the local inbox; opening its link displays the confirmation page without consuming the token, and explicitly submitting the confirmation establishes the session and reaches `/dashboard`.
- Malformed, expired, and already-used confirmation tokens produce a safe recoverable result; a cross-origin confirmation POST is rejected, and confirmation responses retain the no-store and no-referrer protections.
- After sign-out, `/dashboard` redirects to `/auth/signin`; restore the local confirmation-disabled smoke-test setting afterward and do not change hosted Supabase settings or create hosted test users.

## Testing Strategy

### Unit Tests:

- No unit-test framework is configured. Do not introduce one for this routing change.

### Integration Tests:

- Use `npm run smoke` with the local development server and local Supabase, with email confirmation disabled. It creates users and must never target hosted Supabase or a public Worker.
- Run `npm run lint`, `npx astro check`, and `npm run build` after the route and smoke expectation are changed.

### Manual Testing Steps:

1. Sign in with a disposable local account and verify the resulting route is `/dashboard`; verify an anonymous request to `/dashboard` is redirected to `/auth/signin`.
2. Enable email confirmation only in local Supabase, sign up using a local test address, and inspect the message in the local inbox.
3. Open the confirmation link and verify the page waits for an explicit button click; submit it and verify the account is signed in on `/dashboard`.
4. Verify malformed, expired, and reused links, cross-origin POST rejection, response security headers, and sign-out; restore the local smoke baseline afterward.

## Performance Considerations

This changes only an authentication redirect and its smoke-test expectation. It adds no database queries, schema, or background work and requires no separate performance target.

## Migration Notes

No schema or user-data migration is required. Do not change hosted Supabase configuration as part of local verification.

## References

- S-01 outcome and current roadmap risk: `context/foundation/roadmap.md:87-97`
- Account access requirement and first-dog wording: `context/foundation/prd.md:52-56, 71-74`
- Existing signup and confirmation operational contract: `context/deployment/deploy-plan.md:91-95, 137-140, 165-171`
- Current sign-in, protection, and smoke behavior: `src/pages/api/auth/signin.ts:13-19`, `src/middleware.ts:4-20`, `scripts/smoke.mjs:38-58`
- Local-only auth setup and smoke-test safety: `README.md:121-125, 194-210`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Align the Protected Landing Flow

#### Automated

- [x] 1.1 `npm run smoke` passes against local Supabase with email confirmation disabled, including signup, successful sign-in to `/dashboard`, authenticated dashboard access, sign-out, and post-sign-out access denial.
- [x] 1.2 `npm run lint`, `npx astro check`, and `npm run build` pass on the changed worktree.

#### Manual

- [x] 1.3 A valid local email/password sign-in visibly lands on `/dashboard`, and a direct anonymous request to `/dashboard` redirects to `/auth/signin`.

### Phase 2: Verify the Account Lifecycle and Confirmation Safeguards

#### Manual

- [x] 2.1 With local email confirmation enabled, signup sends a message to the local inbox; opening its link displays the confirmation page without consuming the token, and explicitly submitting the confirmation establishes the session and reaches `/dashboard`.
- [x] 2.2 Malformed, expired, and already-used confirmation tokens produce a safe recoverable result; a cross-origin confirmation POST is rejected, and confirmation responses retain the no-store and no-referrer protections.
- [x] 2.3 After sign-out, `/dashboard` redirects to `/auth/signin`; restore the local confirmation-disabled smoke-test setting afterward and do not change hosted Supabase settings or create hosted test users.