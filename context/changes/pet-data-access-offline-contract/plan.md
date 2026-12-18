# Private Pet-Data Access and Offline Contract Implementation Plan

## Overview

Define the privacy boundary and read-only offline expectations that future pet-data slices must satisfy. This foundation change documents the contract and its acceptance scenarios; it does not implement pet storage, offline access, or synchronization.

## Current State Analysis

The app has Supabase SSR authentication and protects `/dashboard`, but it has no pet tables or migrations, browser-side data store, service worker, or offline synchronization. The PRD requires pet data to be restricted to owners and invited users and to be locally available with synchronization after reconnection; the roadmap narrows F-01 to explicit access and offline acceptance expectations without prebuilding storage.

The current auth smoke script tests signup, signin, the protected dashboard, and signout only. There is no unit-test framework or existing pet-data behavior to exercise in this foundation phase.

## Desired End State

A cross-change foundation document states who may access each pet's records, what an already-authenticated account can read offline, how local data is cleared, and what happens when shared access is revoked while a device is disconnected. It also provides acceptance scenarios that future profile and vaccination slices can implement and verify without claiming those behaviors exist today.

### Key Discoveries:

- The PRD restricts pet data to owners and invited users and requires local availability with reconnect synchronization (`context/foundation/prd.md:46-49,98-104`).
- F-01 is explicitly limited to access boundaries and offline/reconnect acceptance checks without prebuilding pet storage (`context/foundation/roadmap.md:72-83`).
- Supabase SSR reads the request's auth cookies in `src/lib/supabase.ts:5-20`; `src/middleware.ts:4-21` authenticates requests and protects `/dashboard`.
- The deployment plan requires authorization and RLS checks before future app tables contain real data (`context/deployment/deploy-plan.md:21-22`); the current Supabase setup has no application tables or migrations (`README.md:103-105`, `supabase/config.toml:53-65`).
- The smoke test covers only the existing auth flow (`scripts/smoke.mjs:38-75`); pet profiles, sharing, and offline behavior are not implemented (`context/deployment/deploy-plan.md:139-141`).

## What We're NOT Doing

- Implementing pet profiles, vaccination storage, database tables, migrations, or RLS policies.
- Adding runtime browser storage, a service worker, offline read UI, an offline write queue, or synchronization behavior.
- Allowing offline sign-in, account switching, or offline mutations.
- Deciding invitee edit permissions beyond this read-only F-01 baseline; broader sharing permissions belong to S-04.
- Guaranteeing immediate remote revocation while a device is disconnected; cached shared data can only be purged after a successful server check.
- Adding application tests or changing existing auth behavior in this documentation-only foundation change.

## Implementation Approach

Add one cross-change foundation document because the access and offline guarantees apply to multiple future roadmap slices. Keep the roadmap as the concise index and cross-check the contract against the PRD, current server-auth boundary, and deployment guidance. Record manual acceptance scenarios for later implementation slices; do not describe them as current app behavior.

## Phase 1: Document the private pet-data and offline contract

### Overview

Publish the agreed per-pet privacy boundary, offline read-only rules, cache lifecycle, revocation limitation, and future acceptance scenarios in a reusable foundation document.

### Changes Required:

#### 1. Cross-change pet-data access and offline contract

**File**: `context/foundation/pet-data-access-offline-contract.md` (new)

**Intent**: Give future pet-data slices one durable source for privacy and offline expectations, so their implementation and verification do not invent access or cache behavior independently.

**Contract**: Define owner access and invitee read-only access per pet for F-01, leaving broader invitee edit permissions to S-04; bind cached access to the already-authenticated account; permit cached reads only; disallow offline login, account switching, and mutations; clear the active account's cache on signout and before account switching; and define reconnect synchronization as refreshing the cache from the server, not uploading local edits. Require a successful server check to enforce revocation and purge that pet's cached records. Explicitly state that revoked records may remain accessible on a disconnected device until reconnection. Include acceptance scenarios for owner, invitee, unrelated account, offline read-only access, reconnect refresh, signout/account switching, and revocation followed by reconnect. Treat authorization and RLS verification as requirements for future data slices, not as implementation in this change.

### Success Criteria:

#### Automated Verification:

- The new foundation contract exists at `context/foundation/pet-data-access-offline-contract.md`.

#### Manual Verification:

- Review confirms the per-pet owner boundary and invitee read-only permission are stated without granting access to unrelated pets.
- Review confirms offline access is limited to cached reads for the already-authenticated account, with no offline sign-in, account switching, or mutations.
- Review confirms signout/account-switch cache cleanup and the reconnect-time revocation limitation are explicit and consistent with the accepted decisions.
- Cross-check confirms the document aligns with the PRD and roadmap and specifies future acceptance scenarios without claiming current app behavior or adding implementation scope.

**Implementation Note**: This is a documentation-only phase. No application build, runtime test, or pet-data behavior test is meaningful until a later slice implements those behaviors.

---

## Testing Strategy

### Unit Tests:

- None for this documentation-only change; the repository has no unit-test framework configured.

### Integration Tests:

- None in F-01. Future data slices must test the documented owner, invitee, and unrelated-account authorization cases against their implemented data policies.
- Future offline-capable slices must verify cached read-only access, server-to-cache refresh after reconnect, signout/account-switch cleanup, and revoked-access cleanup after reconnect.

### Manual Testing Steps:

1. Compare the new contract's owner/invitee rules and offline requirements with `context/foundation/prd.md` and `context/foundation/roadmap.md`.
2. Verify the text makes no promise of immediate revocation while the invitee's device is disconnected.
3. Confirm no application code, schema, storage, sync, or dependency changes are part of F-01.

## Performance Considerations

No runtime behavior changes in this documentation-only change; performance measurement is deferred to the slices that implement local reads and synchronization.

## Migration Notes

No data migration is required. Future pet-data slices own any schema, local-cache, and synchronization migrations they introduce.

## References

- `context/foundation/prd.md:46-49,98-112` — privacy/offline guardrails, access model, and MVP scope.
- `context/foundation/roadmap.md:42-48,72-83,99-109,132-136` — F-01 outcome, dependencies, and downstream slices.
- `context/foundation/README.md:3-15` — cross-change foundation document convention.
- `src/lib/supabase.ts:5-20` and `src/middleware.ts:4-21` — current server auth and route protection.
- `src/pages/api/auth/signout.ts:4-9` — current signout endpoint.
- `context/deployment/deploy-plan.md:21-22,139-141` — future authorization/RLS checks and explicit statement that pet/offline behavior is not implemented.
- `scripts/smoke.mjs:38-75` — existing auth-only smoke coverage.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Document the private pet-data and offline contract

#### Automated

- [x] 1.1 The new foundation contract exists at `context/foundation/pet-data-access-offline-contract.md`. — 956b1c4

#### Manual

- [x] 1.2 Review confirms the per-pet owner boundary and invitee read-only permission are stated without granting access to unrelated pets. — 956b1c4
- [x] 1.3 Review confirms offline access is limited to cached reads for the already-authenticated account, with no offline sign-in, account switching, or mutations. — 956b1c4
- [x] 1.4 Review confirms signout/account-switch cache cleanup and the reconnect-time revocation limitation are explicit and consistent with the accepted decisions. — 956b1c4
- [x] 1.5 Cross-check confirms the document aligns with the PRD and roadmap and specifies future acceptance scenarios without claiming current app behavior or adding implementation scope. — 956b1c4