# Complete Account Access — Plan Brief

> Full plan: `context/changes/complete-account-access/plan.md`

## What & Why

S-01 will make email/password sign-in end at the protected dashboard and verify the account lifecycle, including the existing verified-email confirmation flow. The plan keeps dog-profile creation out of this slice and defers it to S-02, as agreed during planning; the first-dog step in PRD US-01 will not be complete until that later slice is delivered.

## Starting Point

The app already has signup/sign-in forms, a Supabase SSR session, a protected `/dashboard`, and a confirmation page plus POST handler that verifies email after an explicit user click. The remaining mismatch is that successful sign-in goes to the public `/` route, and the local smoke script expects that behavior.

## Desired End State

After successful email/password sign-in, a user lands on `/dashboard`; anonymous visitors remain blocked. Signup continues to require the explicit confirmation action before the session reaches the protected dashboard. Dog creation remains scheduled for S-02.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| S-01 boundary | Account access only; dog creation is deferred to S-02. | S-02 owns dog-profile management, avoiding duplicate or premature pet-data work in the auth slice. |
| Auth flow | Preserve verified-email signup and explicit confirmation. | The deployment contract and current route implementation establish this security behavior. |
| Post-sign-in destination | Use the protected `/dashboard`, not public `/`. | S-01's outcome is a protected home, and the dashboard is already guarded by middleware. |
| Verification | Use local Supabase and its local inbox; do not use hosted account-creating tests. | The smoke script creates users, while hosted Supabase is shared by preview and production. |

## Scope

**In scope:**
- Redirect successful password sign-in to `/dashboard`.
- Update the existing smoke-test redirect expectation.
- Verify local signup, sign-in, protected-route, sign-out, and verified-email confirmation behavior.

**Out of scope:**
- Dog creation, dog-profile storage, and first-dog onboarding actions (S-02).
- OAuth, password recovery, MFA, new confirmation infrastructure, and hosted deployment/configuration changes.

## Architecture / Approach

Keep the current Supabase SSR cookie/session and explicit token-hash confirmation design. Change only the successful sign-in destination and its smoke contract, then validate the confirmation-enabled path locally; do not touch the shared hosted Supabase project.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Align the Protected Landing Flow | Successful sign-in and the smoke test agree on `/dashboard`. | The local test must use local Supabase with email confirmation disabled. |
| 2. Verify the Account Lifecycle and Confirmation Safeguards | The existing confirmation and protected-session behavior is manually verified locally. | Local confirmation settings must be restored; hosted account creation is excluded. |

**Prerequisites:** Local Supabase and the development server are available; use the documented local inbox for confirmation checks.
**Estimated effort:** One short implementation session plus local automated and manual verification.

## Open Risks & Assumptions

- The PRD's first-dog onboarding expectation is intentionally deferred to S-02, so US-01's full first-dog outcome remains pending that slice.
- Hosted SMTP and confirmation configuration are outside this plan and remain governed by the separate owner-approved deployment process.

## Success Criteria (Summary)

- A successful password sign-in lands on the protected `/dashboard`, and anonymous access is denied.
- Local smoke, lint, Astro checks, and build pass; verified-email signup reaches the dashboard only after explicit confirmation.
- Confirmation edge cases are checked locally without modifying hosted settings or creating hosted test users.