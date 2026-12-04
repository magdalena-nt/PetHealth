# Repository Guidelines

See @README.md for the project overview and technology stack.

## Hard rules

- Never write to `context/archive/` — archived changes are immutable. If a resolved target path starts with `context/archive/`, abort and open a new change.
- Never overwrite `context/` contents — this directory is the source of truth for the bootstrap chain (PRD, tech stack, plans, frames).
- Environment secrets (`SUPABASE_URL`, `SUPABASE_KEY`) are server-only via Astro's `astro:env` schema; never expose them to the client.

## Project structure

- `src/pages/` — Astro pages and API routes (`src/pages/api/`).
- `src/components/` — UI components implemented with Astro (`.astro`) and React (`.tsx`).
- `src/layouts/` — Astro layouts.
- `src/lib/` — Shared utilities (`@/lib/supabase.ts`, `@/lib/utils.ts`).
- `src/middleware.ts` — Route protection; add paths to `PROTECTED_ROUTES` to require auth.
- `public/` — Static assets served as-is.
- `supabase/` — Local Supabase config and migrations.
- `context/` — Bootstrap chain artifacts (PRD, tech stack, verification logs).

## Build, test, and dev commands

See @README.md#prerequisites and @README.md#available-scripts for setup and available commands.

## Coding conventions

- TypeScript settings are in @tsconfig.json; lint rules are in @eslint.config.js; lint-staged commands are in @package.json.
- Use `clsx` + `tailwind-merge` (via `@/lib/utils.ts`) for conditional Tailwind classes.
- React components live in `src/components/auth/` and `src/components/ui/`; Astro components live at the `src/components/` root and in `src/components/ui/`.

## Testing

- No unit test framework is configured; see @README.md#smoke-test for the smoke-test workflow and prerequisites.

## Verification and deployment

GitHub Actions are disabled. Follow @README.md#deployment for manual checks and the planned Cloudflare Workers Builds path; do not enable Builds before explicit owner approval or add workflows unless the owner explicitly changes this policy.

## Commits and PRs

- Only one commit exists; commit convention is not yet established. Adopt Conventional Commits (e.g., `feat:`, `fix:`, `chore:`) for consistency.
<!-- BEGIN @przeprogramowani/10x-cli -->

## 10xDevs AI Toolkit - Module 2, Lesson 1

Move from sprint-zero setup to project orchestration with the **roadmap chain**:

```
(Module 1 foundation docs) -> /10x-roadmap -> backlog-ready roadmap items
```

`/10x-roadmap` is the lesson focus. `/10x-new` is intentionally introduced in Module 2, Lesson 2, when a selected roadmap item becomes an implementation change folder.

### Task Router - Where to start

| Skill | Use it when |
| --- | --- |
| **Roadmap (lesson focus)** | |
| `/10x-roadmap` | You have `context/foundation/prd.md` and a scaffolded project baseline, and you need a vertical-first MVP roadmap. The skill reads the PRD, inspects the code baseline, uses available foundation docs such as `tech-stack.md`, `infrastructure.md`, and `deploy-plan.md`, then writes `context/foundation/roadmap.md`. Use it BEFORE creating per-change folders or implementation plans. |
| **Re-run upstream if needed** | |
| `/10x-shape` / `/10x-prd` / `/10x-tech-stack-selector` / `/10x-bootstrapper` / `/10x-agents-md` / `/10x-infra-research` | Bundled from Module 1 so foundation contracts can be fixed before roadmap sequencing. If roadmap generation exposes a PRD gap, repair the PRD before pretending the backlog is ready. |

### How the chain hands off

- `/10x-roadmap` bridges product and implementation. It does not choose frameworks, design schemas, or write a per-change implementation plan.
- The output is `context/foundation/roadmap.md`: ordered milestones, vertical slices, bounded foundations, dependencies, unknowns, risk, and backlog handoff fields.
- Roadmap items should receive stable human-readable identifiers in backlog tools. The actual `context/changes/<change-id>/` folder is created in Lesson 2 with `/10x-new`.

### Roadmap boundaries

- Default to vertical slices: user-visible outcomes that cross UI, data, business logic, and integrations.
- Horizontal work is allowed only as a bounded enabler that names the downstream vertical milestone it unlocks.
- Avoid orphan horizontal work such as "build the whole database", "build all API endpoints", or "design the whole UI" before the first user-visible flow.
- Roadmap is not a calendar estimate. Do not invent dates, story points, or sprint velocity unless the user explicitly asks for a separate planning artifact.

### Foundation paths used by this lesson

- `context/foundation/prd.md` - input
- `context/foundation/tech-stack.md` - optional input
- `context/foundation/infrastructure.md` - optional input
- `context/deployment/deploy-plan.md` - optional input
- `context/foundation/roadmap.md` - output
- `context/foundation/lessons.md` - recurring rules and pitfalls
- `docs/reference/contract-surfaces.md` - load-bearing names registry

Skills must not write to `context/archive/`. Archived changes are immutable; if a resolved target path starts with `context/archive/`, abort with: "This change is archived. Open a new change with `/10x-new` instead."

<!-- END @przeprogramowani/10x-cli -->
