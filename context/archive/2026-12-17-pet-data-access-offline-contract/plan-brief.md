# Private Pet-Data Access and Offline Contract — Plan Brief

> Full plan: `context/changes/pet-data-access-offline-contract/plan.md`

## What & Why

This plan defines the minimum privacy and offline expectations that future pet-data slices must implement. It prevents later work from guessing who can see a pet's records, what a disconnected user can do, or when cached shared data is removed after revocation.

## Starting Point

Supabase SSR authentication and protected-route handling exist, but there are no pet tables, local pet-data cache, service worker, or offline behavior. The PRD requires private owner/invitee access and offline availability, while the roadmap says F-01 should specify acceptance expectations without prebuilding storage.

## Desired End State

A reusable foundation document states the per-pet owner and invitee access boundary and defines cached reads for the already-authenticated account. It also explains cache cleanup, the unavoidable revocation delay while a device is offline, and acceptance scenarios for later data slices; it does not claim that offline functionality already exists.

## Key Decisions Made

| Decision | Choice | Why |
| --- | --- | --- |
| Offline actions | Cached reads only; no offline mutations | Keeps the foundation scope narrow and avoids a pending-write queue. |
| Offline identity | Only the account already authenticated on that device; no offline sign-in or account switching | Preserves useful outage access while keeping cached data bound to one identity. |
| Invitee permissions | Read-only in F-01; broader edit permissions remain for S-04 | Establishes least privilege without deciding future sharing roles. |
| Cache cleanup | Clear on signout and before switching accounts | Reduces exposure on shared devices and prevents cross-account display. |
| Revocation while offline | Enforce on the next successful server check and purge the revoked pet's cache then | A disconnected device cannot receive an immediate revocation; the contract must state that limitation. |
| Reconnect sync | Refresh cached records from the server; do not upload offline edits | Implements the read-only offline choice while retaining reconnect refresh expectations. |
| Offline conflicts | No offline changes, so offline-write conflict handling is out of scope | There are no queued mutations to reconcile in this change. |
| Verification | Document manual acceptance scenarios now; require automated authorization/offline tests in implementing slices | Fits the docs-only scope and existing test setup. |

## Scope

**In scope:**
- A new cross-change foundation contract for per-pet access and offline read behavior.
- Cache cleanup and reconnect-time revocation expectations.
- Manual acceptance scenarios for future pet-data implementation slices.

**Out of scope:**
- Pet tables, migrations, RLS policy implementation, runtime local storage, service workers, offline writes, sync infrastructure, and application tests.
- Immediate remote revocation while a device is disconnected.

## Architecture / Approach

Create `context/foundation/pet-data-access-offline-contract.md` as the reusable source of expectations spanning profile, vaccination, and sharing slices. It will reference the PRD and roadmap and specify future authorization and acceptance checks; no runtime component changes in F-01.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Document the private pet-data and offline contract | One cross-change document with access rules, offline cache boundaries, and later-slice acceptance scenarios | Cached shared data cannot be remotely purged while the device is disconnected. |

**Prerequisites:** Existing PRD and roadmap; no application or infrastructure prerequisites.
**Estimated effort:** One documentation-focused session.

## Open Risks & Assumptions

- A revoked invitee may still access already-cached records while fully disconnected; the contract requires purge and denial at the next successful server check, not immediate revocation.
- The contract records expected future behavior only; current code has no pet data or offline implementation to verify.

## Success Criteria (Summary)

- Future slices have one explicit per-pet owner/invitee access contract, with invitees read-only for this baseline.
- Offline access is limited to cached reads for the already-authenticated account, and cache cleanup/revocation behavior is unambiguous.
- The document remains aligned with PRD and roadmap scope and does not add pet-data implementation.