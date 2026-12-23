# Manage a Dog Profile — Plan Brief

> Full plan: `context/changes/manage-dog-profile/plan.md`

## What & Why

Let a signed-in owner add, view, edit and remove private dog profiles in an installable app that still shows them without a connection, for example at a vet clinic. It is roadmap item S-02 and the base for vaccination reminders (S-03) and sharing (S-04).

## Starting Point

Registration, sign-in and a protected but empty home page work. There are no app tables, no offline or install support, and the pages still carry starter branding, mostly in English. The F-01 contract already defines who may see pet data and how offline access must behave.

## Desired End State

The owner opens Pet Health, sees their dogs in Polish alphabetical order and manages them there. On Android the app installs from a button. Offline it opens with the last refreshed dogs, shows how old they are and blocks changes. Signing out removes the dogs from the device at once, even offline.

## Key Decisions Made

| Decision          | Choice                                             | Why                                                  | Source        |
| ----------------- | -------------------------------------------------- | ---------------------------------------------------- | ------------- |
| Offline use       | Read-only, active account only                     | Avoids conflicting offline edits and data leaks      | F-01 contract |
| Birth date        | Optional, shown as "nieznana" when missing         | Rescue dogs can be saved without invented data       | Plan          |
| Breed             | Optional free text                                 | Handles mixed breeds with no list to maintain        | Plan          |
| Removal           | Confirm, then permanent                            | Simple, and private data is really gone              | Plan          |
| List order        | Polish alphabetical; same names oldest-added first | Easy to scan with many dogs                          | Plan          |
| Edit clash        | Refuse the stale save and load current data        | No change disappears silently                        | Plan          |
| Offline sign-out  | Clear the device now, finish on the server later   | Private data leaves the device immediately           | Plan          |
| Offline notice    | Bar with last refresh date and time                | The user can judge how far to trust the data         | Plan          |
| Language          | Polish everywhere, including auth pages            | Matches the PRD's user                               | Plan          |
| Identity          | "Pet Health", simple paw icon, new landing page    | The installed app looks like the product             | Plan          |
| Installation help | Android button only; iPhone deferred               | Owner's choice for this slice                        | Plan          |
| Testing           | Access script plus Playwright                      | Covers both database rules and real browser behavior | Plan          |
| Rollout           | Owner applies the table before the merge           | The app never goes live without its table            | Plan          |

## Scope

**In scope:**

- Dogs table with owner-only access rules, and the dog API
- Polish dog, auth and landing pages
- On-device copy, refresh on reconnection, and clearing on sign-out or account switch
- Android installation and offline opening
- Automated access and browser tests, and the hosted rollout

**Out of scope:**

- Vaccinations and sharing
- Offline changes or offline sign-in
- iPhone install guidance and iPhone checks
- Restoring removed dogs, approximate birth dates, breed lists and photos
- Translating the Supabase confirmation email

## Architecture / Approach

```text
Dog screen -> /api/dogs -> Supabase (owner-only rules)
    |
    +-> one on-device record: active account, dogs, refresh time

Service worker -> app files and an empty offline page only
```

The browser never talks to Supabase directly. Dog data is kept on the device in one place, so sign-out has one place to clear. The service worker never stores private responses. The server learns to tell "signed out" from "could not check", so an outage cannot erase the offline copy.

## Phases at a Glance

| Phase                                  | What it delivers                               | Key risk                                                      |
| -------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------- |
| 1. Dogs table and access rules         | Private storage, proven with two accounts      | A rule gap would expose another owner's dogs                  |
| 2. Dog API and reliable sign-in checks | Safe operations and outage handling            | Changes sign-in checks used by every page                     |
| 3. Polish dog screens and app identity | The full online workflow                       | Largest visual change; translation touches working auth pages |
| 4. Private on-device copy and sign-out | Refresh and guaranteed clearing                | A late response could restore cleared data                    |
| 5. Installable app and offline opening | Android install and opening with no connection | Service workers persist on devices after a bad release        |
| 6. Approved hosted rollout             | Live, verified feature                         | Preview and production share one database                     |

**Prerequisites:** F-01 and S-01 (done), Docker with local Supabase, and a new feature branch. Phase 6 also needs hosted Supabase access, an Android phone, two test accounts and the owner's approval.
**Estimated effort:** About 6–8 working sessions across 6 phases; Phases 3–5 are the largest.

## Open Risks & Assumptions

- The PRD requires both Chrome and Safari. Safari stays unverified after this slice, so that requirement is only partly met.
- Cached dogs remain readable on a lost, signed-in phone; the contract sets no time limit.
- Sign-out keeps its current behavior of ending the account's sessions on all devices.
- Tests are run manually before merging; nothing blocks an untested merge.

## Success Criteria (Summary)

- An owner can manage their dogs, and no other account can see or change them.
- Saved dogs open without a connection, with their age clearly shown.
- No dog data remains on the device after sign-out or an account switch.
