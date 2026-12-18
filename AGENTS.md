# Repository Guidelines

See @README.md for the project overview and technology stack.

## Hard rules

- Never write to `context/archive/` — archived changes are immutable. If a resolved target path starts with `context/archive/`, abort and open a new change.
- Never overwrite `context/` contents — this directory is the source of truth for the bootstrap chain (PRD, tech stack, plans, frames).
- Environment secrets (`SUPABASE_URL`, `SUPABASE_KEY`) are server-only via Astro's `astro:env` schema; never expose them to the client.
- Never enter plan mode by yourself, only when the user explicitly asks for it.
- Do not use jbcontext in the project.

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

## 10xDevs AI Toolkit - Module 2, Lesson 2

Turn one roadmap item into the first implementation cycle with the **change planning chain**:

```
/10x-roadmap -> /10x-new -> /10x-plan -> /10x-plan-review -> /10x-implement
```

`/10x-new`, `/10x-plan`, `/10x-plan-review`, and `/10x-implement` are the lesson focus. `/10x-frame` and `/10x-research` are not required rituals here; they are escalation paths introduced in the next lesson.

### Task Router - Where to start

| Skill | Use it when |
| --- | --- |
| **Change setup (lesson focus)** | |
| `/10x-new <change-id>` | You selected a roadmap item and need a stable change folder. Creates `context/changes/<change-id>/change.md` so planning, implementation, progress, commits, and later review all share one identity. Use AFTER roadmap selection, BEFORE `/10x-plan`. |
| **Planning (lesson focus)** | |
| `/10x-plan <change-id>` | You have a change folder and need a reviewable implementation plan. Reads roadmap context, foundation docs, codebase evidence, and any existing change notes; writes `plan.md` and `plan-brief.md` with phases, file contracts, success criteria, and `## Progress`. |
| **Plan readiness (lesson focus)** | |
| `/10x-plan-review <change-id>` | You have `plan.md` and need a light pre-code readiness check. Use it to catch missing end state, weak contracts, malformed progress, scope drift, or blind spots before code changes begin. |
| **Implementation (lesson focus)** | |
| `/10x-implement <change-id> phase <n>` | You have an approved plan and want to execute one phase with verification, manual gate, commit ritual, and SHA write-back to `## Progress`. |
| **Lifecycle closure** | |
| `/10x-archive <change-id>` | A change is merged or intentionally closed. Move it out of active `context/changes/` into archive state. |

### How the chain hands off

- `/10x-new` creates the durable change identity.
- `/10x-plan` turns that identity into an implementation contract.
- `/10x-plan-review` checks the plan before the agent mutates code.
- `/10x-implement` executes one planned phase, verifies, asks for manual confirmation when needed, commits, and records progress.

### Lesson boundaries

- Plan is the default router after roadmap selection. Start with `/10x-plan` unless the problem is unclear or external evidence is blocking.
- Do not run `/10x-frame + /10x-research` as ceremony for every change.
- Do not turn this lesson into a full end-to-end product build. A checkpoint with a planned and partially or fully implemented stream is valid.
- Code review of the implemented diff belongs to Lesson 3 via `/10x-impl-review`.
- Lifecycle closure via `/10x-archive` after a change is merged or intentionally closed.

### Paths used by this lesson

- `context/foundation/roadmap.md` - upstream roadmap
- `context/changes/<change-id>/change.md` - change identity
- `context/changes/<change-id>/plan.md` - implementation contract
- `context/changes/<change-id>/plan-brief.md` - compressed handoff
- `context/foundation/lessons.md` - recurring rules and pitfalls
- `docs/reference/contract-surfaces.md` - load-bearing names registry

Skills must not write to `context/archive/`. Archived changes are immutable; if a resolved target path starts with `context/archive/`, abort with: "This change is archived. Open a new change with `/10x-new` instead."

<!-- END @przeprogramowani/10x-cli -->
