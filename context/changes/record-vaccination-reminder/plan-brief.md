# Record a Vaccination and Its Reminder — Plan Brief

> Full plan: `context/changes/record-vaccination-reminder/plan.md`

## What & Why

Owners of several dogs lose track of paper records and miss vaccination dates. This change lets an owner record a vaccination, confirm or change a suggested next date, and see what is due on the home screen. It is roadmap slice S-03, the first full proof that the app does its main job.

## Starting Point

Signed-in users can already manage private dog profiles in an installable app that stays readable offline. Vaccinations do not exist yet: there is no table, route or screen for them, and the on-device copy holds only dogs.

## Desired End State

The home screen opens with a list of overdue and upcoming vaccinations for all dogs. Each dog has a vaccinations screen for adding, editing and removing entries. Everything stays readable offline and visible only to the owner.

## Key Decisions Made

| Decision             | Choice                                                                                        | Why                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Vaccine types        | Wścieklizna, Podstawowe, Leptospiroza, Kaszel kenelowy, Borelioza, and Inne with a typed name | Reliable suggestions for common types, and nothing is impossible to record               |
| Suggested interval   | 12 months for every type; the owner can change the date                                       | The PRD's default, and it errs on the early side                                         |
| Alert window         | From 30 days before the date, plus overdue dates until dealt with                             | A missed date must not silently disappear                                                |
| Repeated vaccination | Only the latest entry of each type per dog gives a reminder; older ones stay stored           | Old reminders end by themselves, and removing a mistaken entry restores the previous one |
| Dog's screen         | Current entries shown, older ones in a closed section                                         | Any mistake can be corrected without building a history view                             |
| No further dose      | The next date may be cleared; no reminder follows                                             | Avoids invented dates                                                                    |
| Changed given date   | A stored or hand-changed next date stays, and the new suggestion is offered                   | Never overwrites a date the owner confirmed                                              |
| Hosted migration     | The agent runs read-only checks; the owner runs the push                                      | Keeps production database changes in the owner's hands                                   |
| Data loading         | Vaccinations travel with the dogs in one request and one device record                        | Existing offline and sign-out protection covers them unchanged                           |

## Scope

**In scope:**

- Vaccinations table with owner-only access, and API routes
- Dog's vaccinations screen, form and removal
- Home screen alert, online and offline
- Access and browser tests, documentation, hosted rollout

**Out of scope:**

- Push or email reminders, and snoozing alerts
- A full history view, different intervals per type, puppy schedules
- Appointments, medication and documents
- Offline changes
- Sharing with other people (S-04)

## Architecture / Approach

A new `vaccinations` table takes its access rules from the dog it belongs to and is deleted with it. Writes use new `/api/vaccinations` routes built like the dog routes. Reads are added to `GET /api/dogs`, so one check still decides whether the app is current, offline or signed out. Reminder rules run on the device, so the alert stays correct offline as days pass.

## Phases at a Glance

| Phase                                     | What it delivers                                         | Key risk                                                 |
| ----------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------- |
| 1. Vaccinations table and access rules    | Table with owner-only rules, proven with two accounts    | A local command reaching the linked hosted database      |
| 2. Vaccination rules and API              | Date and reminder rules, write routes, combined response | Changing shared helpers without affecting dog routes     |
| 3. On-device copy and vaccinations screen | List, form, removal and offline reading                  | The device format change and existing browser tests      |
| 4. Home screen alert and documentation    | Overdue and upcoming alert, updated guides               | Date boundaries around "today" and day 30                |
| 5. Approved hosted rollout                | Working preview and production                           | Deploying before the table exists breaks the home screen |

**Prerequisites:** S-02 and F-01 are done; Docker and local Supabase running; the owner available for the hosted push, preview, Android and merge steps.
**Estimated effort:** Five phases, with owner confirmation after Phases 1, 3 and 4 and throughout Phase 5.

## Open Risks & Assumptions

- The Supabase CLI is linked to the hosted project that production uses. Local work must pass `--local`.
- The 12-month suggestion is a default, not veterinary advice. Core vaccines are often repeated less often, so owners may need to correct the date.
- The new build discards the older on-device copy, so offline data returns only after one online visit.
- Behavior on iPhone remains unverified.

## Success Criteria (Summary)

- An owner can add a dog, record a vaccination, confirm the suggested date and see the reminder on the home screen.
- Overdue dates stay visible until a newer vaccination is recorded or the date is changed or cleared.
- Vaccinations are readable offline, disappear from the device at sign-out, and are never visible to another account.
