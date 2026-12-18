# Private Pet-Data Access and Offline Contract

This F-01 contract defines what future dog-profile (S-02), vaccination (S-03), and sharing (S-04) slices must implement and verify. It applies the [PRD](prd.md)'s privacy, access-control, and offline requirements to those [roadmap](roadmap.md) slices. It does not add or verify application behavior, storage, schema, policies, or synchronization.

## Per-pet access

- **Owner:** An authenticated owner can read and manage their own pet's profile and associated records online, within the operations each slice supports.
- **Invitee:** An authenticated account with an active invitation grant can read the selected pet's profile and associated records. The F-01 baseline grants no write access. Any broader invitee edit permissions are for S-04 to decide.
- **Everyone else:** Accounts that neither own the pet nor have an active grant for it cannot read or change its records. Unauthenticated users have no access. Owning or being invited to one pet gives no access to any other pet.

## Offline reads and cache lifecycle

- **Read-only for the active account.** While disconnected, the app may show only records previously fetched under that account's authorization and cached for that same account. The account must already have authenticated on that device. No offline sign-in, account switching, or mutations are allowed, including for owners. If a record is not cached for the active account, it is unavailable offline.
- **Clear on signout and before switching.** Signout must clear the outgoing account's pet-data cache and end access to its cached views. Before any online account switch, clear the outgoing account's cache before activating the next account. Never show one account's cached records to another account or to a signed-out user.
- **Refresh from the server on reconnect.** Recheck authorization and refresh the active account's cache with current records the server authorizes it to read. Synchronization is server-to-cache only: offline edits are neither saved nor queued, so there are no local edits to upload or reconcile.
- **Enforce revocation on the next successful server check.** A disconnected device cannot learn that an owner's grant was revoked, so already-cached records for that pet may remain readable to the active invitee while disconnected. Reconnecting alone does not confirm access or revocation. As soon as a successful server check establishes that the grant was revoked, deny further access and purge that pet's profile and all associated cached records from the invitee's cache. A failed check is not confirmation of revocation or renewed access.

## Acceptance scenarios for future slices

| Scenario | Expected result |
| --- | --- |
| Owner | Online, the owner can read and perform supported writes on their own pet's profile and associated records. Ownership does not grant access to someone else's pets. |
| Invitee | An account granted access to one of an owner's pets can read that pet's records, cannot write them under the F-01 baseline, and cannot access the owner's other pets without a separate grant. |
| Unrelated account | An authenticated account with no grant for a pet cannot read or change its records, even with a known record ID. A signed-out user cannot read the records either. |
| Offline read-only | After signing in online and loading authorized records, disconnect the device. Only that account's cached records are readable; uncached records are unavailable, and sign-in, switching accounts, and creating, editing, or deleting records are blocked. |
| Reconnect refresh | Change an authorized record on the server while the device is offline. On reconnect, the cache reflects the server's current record after a successful refresh. No offline changes are uploaded. |
| Signout and account switching | After loading records, sign out and confirm the outgoing account's cache is cleared and its records cannot be read offline. Separately, switch accounts online and confirm the outgoing cache is cleared before the next account becomes active. |
| Revocation followed by reconnect | Cache a shared pet's records as an invitee and disconnect. Revoke the grant from the owner's online session. The cached records may still be readable while disconnected. After reconnect and a successful server check confirming the revocation, access is denied and that pet's cached records are gone, including if the device goes offline again. |

Future slices must verify per-pet authorization at the server and Supabase row-level security (RLS) policies for their data, not just which controls the UI displays. Verify allowed and denied reads and writes with the relevant account roles before real data enters application tables, as required by the [deployment plan](../deployment/deploy-plan.md#shared-project-safeguards). Implementing slices should automate the applicable authorization and offline scenarios; the existing auth smoke test does not cover them.