# Repository Guidelines

See @README.md for the project overview and technology stack.

## Hard rules

- Never write to `context/archive/` — archived changes are immutable. If a resolved target path starts with `context/archive/`, abort and open a new change.
- Never overwrite `context/` contents — this directory is the source of truth for the bootstrap chain (PRD, tech stack, plans, frames).
- Environment secrets (`SUPABASE_URL`, `SUPABASE_KEY`) are server-only via Astro's `astro:env` schema; never expose them to the client.
- Never enter plan mode by yourself, only when the user explicitly asks for it.
- Do not use jbcontext in the project.
- Keep private data on the device only through `src/lib/dog-cache.ts`. The service worker must never store API responses or signed-in pages.
- Run `npm run smoke`, `npm run test:access` and `npm run test:e2e` only against local services, never hosted ones.
- The Supabase CLI may be linked to the hosted production project. Pass `--local` to every Supabase command that accepts it. On the hosted project, run only the read-only `migration list --linked` and `db push --dry-run --linked`; the owner runs the actual push.

## Project structure

- `src/pages/` — Astro pages and API routes (`src/pages/api/`).
- `src/components/` — UI components implemented with Astro (`.astro`) and React (`.tsx`).
- `src/layouts/` — Astro layouts.
- `src/lib/` — Shared utilities (`@/lib/supabase.ts`, `@/lib/utils.ts`), including the vaccination and reminder rules (`@/lib/vaccinations.ts`), which the server and the browser share.
- `src/service-worker/` and `integrations/` — The service worker and the build step that writes it to `dist/client/sw.js`.
- `src/middleware.ts` — Route protection; add paths to `PROTECTED_ROUTES` to require auth.
- `public/` — Static assets served as-is, including the app manifest and icons.
- `supabase/` — Local Supabase config and migrations. After a schema change, run `npm run db:types`.
- `tests/e2e/` — Playwright browser tests.
- `context/` — Bootstrap chain artifacts (PRD, tech stack, verification logs).

## Build, test, and dev commands

See @README.md#prerequisites and @README.md#available-scripts for setup and available commands.

## Coding conventions

- TypeScript settings are in @tsconfig.json; lint rules are in @eslint.config.js; lint-staged commands are in @package.json.
- Use `clsx` + `tailwind-merge` (via `@/lib/utils.ts`) for conditional Tailwind classes.
- React components live in `src/components/auth/`, `src/components/dogs/`, `src/components/vaccinations/` and `src/components/ui/`; Astro components live at the `src/components/` root, in `src/components/dogs/` and in `src/components/ui/`.

## Testing

- No unit test framework is configured. See @README.md#smoke-test for the auth smoke test and @README.md#access-and-browser-tests for the access and browser tests.
- Offline behavior is described in @README.md#dogs-vaccinations-offline-use-and-installation. iPhone behavior is unverified.

## Verification and deployment

GitHub Actions are disabled. Follow @README.md#deployment for manual checks and the planned Cloudflare Workers Builds path; do not enable Builds before explicit owner approval or add workflows unless the owner explicitly changes this policy. Merging does not apply migrations: the owner applies them first, as described in @README.md#database-changes-before-a-merge.

## Commits and PRs

- Use Conventional Commits (e.g., `feat:`, `fix:`, `chore:`), with the change ID as the scope for planned changes: `feat(<change-id>): …`.
<!-- BEGIN @przeprogramowani/10x-cli -->

## 10xDevs AI Toolkit - Module 2, Lesson 3

Review AI-generated code before merge with the **implementation review chain**:

```
/10x-implement -> /10x-impl-review -> triage -> (/10x-lesson | fix | skip | disagree)
```

`/10x-impl-review` is the lesson focus. Review is a quality gate, not an instruction to fix every finding.

### Task Router - Where to start

| Skill | Use it when |
| --- | --- |
| **Code review (lesson focus)** | |
| `/10x-impl-review <change-id>` | You have implemented code and want a structured review before merge. The skill checks plan adherence, scope discipline, safety and quality, architecture, pattern consistency, and success criteria, then presents findings for triage. |
| **Recurring lesson outcome** | |
| `/10x-lesson` | A finding reveals a recurring project rule or agent failure pattern. Record it in `context/foundation/lessons.md` instead of treating it as a one-off note. |

### Triage discipline

- Severity says how bad the finding is. Impact says how much the decision matters now.
- Valid outcomes: fix now, fix differently, skip, accept as risk, record as recurring rule (`/10x-lesson`), disagree.
- Fix critical findings. Do not burn hours on low-impact observations just because the agent found them.
- Conscious skipping of low-impact findings is a valid review outcome, not negligence.
- If you disagree with a finding, record why. Wrong agent reasoning is also signal.

### Review boundaries

- This lesson reviews implemented code. It does not create the plan, execute new phases, or teach CI review.
- Testing strategy and quality gates are introduced in Module 3.
- Do not use `/10x-contract` as a triage outcome in this lesson.

### Paths used by this lesson

- `context/changes/<change-id>/plan.md` - expected implementation contract
- `context/changes/<change-id>/reviews/` - review output
- `context/foundation/lessons.md` - recurring lessons

Skills must not write to `context/archive/`. Archived changes are immutable; if a resolved target path starts with `context/archive/`, abort with: "This change is archived. Open a new change with `/10x-new` instead."

<!-- END @przeprogramowani/10x-cli -->
