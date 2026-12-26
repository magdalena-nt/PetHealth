# 10x Astro Starter

![](./public/template.png)

A modern, opinionated starter template for building fast, accessible web applications.

## Tech Stack

- [Astro](https://astro.build/) v7 - Modern web framework with server-first rendering
- [React](https://react.dev/) v19 - UI library for interactive components
- [TypeScript](https://www.typescriptlang.org/) v6 - Type-safe JavaScript
- [Tailwind CSS](https://tailwindcss.com/) v4 - Utility-first CSS framework
- [Supabase](https://supabase.com/) - Authentication and backend-as-a-service
- [Cloudflare Workers](https://workers.cloudflare.com/) - Edge deployment runtime

## Prerequisites

- Node.js v22.14.0 (as specified in `.nvmrc`)
- npm (comes with Node.js)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/przeprogramowani/10x-astro-starter.git
cd 10x-astro-starter
```

2. Install dependencies:

```bash
npm install
```

3. Set up Supabase and configure environment variables — see [Supabase Configuration](#supabase-configuration) below.

4. Create a `.dev.vars` file for local Cloudflare dev secrets:

```bash
cp .env.example .dev.vars
```

5. Run the development server:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` - Start development server (Cloudflare workerd runtime)
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint with type-checked rules
- `npm run lint:fix` - Auto-fix ESLint issues
- `npm run format` - Run Prettier
- `npm run smoke` - Smoke test the auth flow against a running server (`BASE_URL`, defaults to `http://localhost:4321`)
- `npm run test:access` - Check that only the owner can read or change a dog and its vaccinations (local services only; see [Access and browser tests](#access-and-browser-tests))
- `npm run test:e2e` - Build the app and test it in Chromium (local services only)
- `npm run db:types` - Regenerate `src/lib/database.types.ts` from local Supabase

## Project Structure

```md
.
├── src/
│ ├── layouts/ # Astro layouts
│ ├── pages/ # Astro pages
│ │ └── api/ # API endpoints
│ ├── components/ # UI components (Astro & React)
│ ├── lib/ # Shared code, including the vaccination rules and the on-device copy
│ └── service-worker/ # Source of the service worker
├── integrations/ # Build step that writes dist/client/sw.js
├── public/ # Public assets, including the app manifest and icons
├── supabase/ # Local Supabase config and database migrations
├── scripts/ # Smoke test, access test and type generation
├── tests/e2e/ # Browser tests
├── wrangler.jsonc # Cloudflare Workers config
```

## Supabase Configuration

This project uses [Supabase](https://supabase.com/) for authentication and for storing dog profiles and vaccinations. Environment variables are declared via Astro's `astro:env` schema and are treated as **server-only secrets** — they are never exposed to the client.

### First-time setup (local, no cloud project needed)

Requires [Docker](https://www.docker.com/) and ~7 GB RAM. The repository already contains `supabase/config.toml`; do not run `supabase init`.

1. Copy the example into local-only environment files:

```bash
cp .env.example .env
cp .env.example .dev.vars
```

2. Start the local stack (downloads Docker images on first run):

```bash
npx supabase start
```

3. Privately copy the local API URL and publishable/anon key printed by the CLI into both `.env` and `.dev.vars`. Use `http://127.0.0.1:54421` for `SUPABASE_URL`, the local publishable/anon key for `SUPABASE_KEY`, and `http://127.0.0.1:4321` for `APP_ORIGIN`. Never paste credential-bearing CLI output into chat or commit these files.

4. To stop the stack when done:

```bash
npx supabase stop
```

The local Studio UI is available at `http://127.0.0.1:54423`; the email inbox is at `http://127.0.0.1:54424`.

### Database migrations and types

Dog profiles are stored in the `public.dogs` table and their vaccinations in `public.vaccinations`, both created by the migrations in `supabase/migrations/`. Row-level security lets only the owner read or change a dog. A vaccination has no owner of its own: access follows the owner of its dog, and removing the dog removes it too.

The Supabase CLI may be linked to the hosted project, and some of its commands then target the hosted database by default. For local work, pass `--local` to every command that accepts it.

The first `npx supabase start` applies all migrations; apply ones added later to a running local stack with:

```bash
npx supabase migration up --local
```

After changing the schema, regenerate the committed types with `npm run db:types`. Do not edit `src/lib/database.types.ts` by hand.

Nothing applies migrations to the hosted project automatically; see [Database changes before a merge](#database-changes-before-a-merge).

### Using a cloud Supabase project instead

If you use hosted Supabase, add these variables to your local `.env` and `.dev.vars` files. Deployment uses one hosted project shared by preview and production; never use a service-role key or database password in the app.

| Variable       | Description                                                |
| -------------- | ---------------------------------------------------------- |
| `SUPABASE_URL` | Project URL from Supabase dashboard → Settings → API       |
| `SUPABASE_KEY` | `anon` public key from Supabase dashboard → Settings → API |

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

### Email confirmation in local development

Local Supabase defaults to email confirmation disabled so the baseline smoke test can sign in immediately. For a separate confirmation-flow test, temporarily enable `auth.email.enable_confirmations` in the local `supabase/config.toml`, set the local Site URL and redirect allowlist to `http://127.0.0.1:4321` and `http://127.0.0.1:4321/auth/confirm`, and use the token-hash confirmation template described below. Restart local Supabase, open the email in the local inbox, and verify that opening the link does not confirm the account until you press **Potwierdź adres e-mail**. Restore the baseline local setting afterward. Never change hosted settings to run the smoke test, and never run the smoke test against hosted Supabase.

For the hosted project, set the production Site URL to `https://pethealth.parchawka.workers.dev`, allow only the production and preview `/auth/confirm` URLs, require email confirmation, and configure the signup email link as `{{ .RedirectTo }}?token_hash={{ .TokenHash }}`. Configure a verified SMTP sender and suitable rate limits in Supabase. These are owner-managed settings; review and record existing values before changing them.

### Auth routes

| Route                 | Description                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `/auth/signin`        | Email/password sign-in form                                                                      |
| `/auth/signup`        | Email/password sign-up form                                                                      |
| `/auth/confirm-email` | Post-signup "check your inbox" page                                                              |
| `/auth/confirm`       | Confirmation page; a user click submits the one-time token for verification                      |
| `/dashboard`          | The signed-in user's dogs and vaccinations (redirects to `/auth/signin` if unauthenticated)      |
| `/offline`            | Public page without account data, shown by the service worker when `/dashboard` cannot be loaded |

Route protection is handled in `src/middleware.ts`. Add paths to the `PROTECTED_ROUTES` array there to require authentication.

## Dogs, vaccinations, offline use and installation

- **Dogs:** `/dashboard` lists the signed-in user's dogs, which can be added, edited and permanently removed. The browser never talks to Supabase: it calls the JSON routes under `/api/dogs`, which use the user's session. A save based on outdated data is refused, and the current data is loaded.
- **Vaccinations:** each dog has a screen where its vaccinations can be added, edited and permanently removed, through `/api/vaccinations`. `GET /api/dogs` returns them together with the dogs. The form suggests a next date 12 months after the given one, which the owner can change or clear.
- **Reminders:** the home screen lists the vaccinations of all dogs that are overdue or due within 30 days, by next date. For each dog and vaccine only the most recently given entry counts; if it has no next date, there is no reminder. The rules are in `src/lib/vaccinations.ts` and run on the device with its local date, so the list stays correct offline. Nothing is sent outside the app.
- **On-device copy:** after each successful check with the server, the active account's dogs and vaccinations are saved as one record in `localStorage` by `src/lib/dog-cache.ts`, the only module that handles private data on the device. A record in an older format is discarded. While a check fails, the saved data stays readable with the time of the last refresh, and changes are blocked. Nothing is queued for later.
- **Signing out** removes the dogs and vaccinations from the device at once. Without a connection, the server session is ended on the next connected visit, before anyone can sign in.
- **Service worker:** `npm run build` writes `dist/client/sw.js` from `src/service-worker/sw.js`, with a new build ID and the list of files in `_astro` and `icons`. It stores only those files and `/offline`, never API responses or signed-in pages. `/dashboard` is loaded from the network first; `/offline` replaces it after a network failure, a 5xx response or 5 seconds without a response. Other pages are left to the browser. A new version takes over once all pages using the old one are closed.
- **Development:** `npm run dev` has no service worker. To try offline opening, build the app, start Wrangler as described in [Smoke test](#smoke-test), open the app once, and then stop Wrangler.
- **Installation:** Chromium browsers, including Chrome on Android, can install the app. When the browser offers it, the home screen shows a card with an install button, until the app is installed or the card is dismissed. Behavior on iPhone, including installation and offline opening, has not been verified, and the app gives no iPhone instructions.

## Deployment

The production release path is Cloudflare Workers Builds after a protected PR updates `master`; the Builds connection is active, and merging a PR can deploy to the public production Worker. GitHub Actions is disabled and is not used for deployment or checks. The production Worker is `pethealth` (`https://pethealth.parchawka.workers.dev`); preview is the separately named `pethealth-preview` Worker (`https://pethealth-preview.parchawka.workers.dev`). Both use the same hosted Supabase project and therefore share users and data.

### Owner setup and safeguards

- Create or use the intended Cloudflare account, verify its email, enable MFA, confirm you can administer Workers and Git connections, and review plan limits and possible charges. Confirm the account's `workers.dev` subdomain is `parchawka`; no custom application domain or DNS change is required.
- Use the exact Worker targets `pethealth` and `pethealth-preview`. Provision them only when the reviewed application revision is ready; do not replace an existing Worker or publish a placeholder without explicit approval. Treat the preview URL as public unless access protection is configured.
- Confirm GitHub repository admin access and permission to install/request the Cloudflare Workers & Pages app. Disable Actions at repository level before any planned push. Protect `master` so every change requires a PR, including administrators, with no bypass actors, force pushes, or deletion. Preserve stricter existing rules and resolve Actions-dependent required checks only with owner approval; do not weaken protections or add new checks silently.
- Use exactly one hosted Supabase project for both Workers. In its dashboard, privately obtain the Project URL and anon/publishable key (never the service-role key, database password, or personal access token). Set the production Site URL and exact production/preview `/auth/confirm` allowlist entries, require email confirmation, and use `{{ .RedirectTo }}?token_hash={{ .TokenHash }}` in the signup template. Configure a verified SMTP sender domain, custom SMTP credentials, and appropriate rate limits; keep credentials private and record prior non-secret settings for recovery.
- Install Node `22.14.0`, npm, Git, and Docker Desktop; start Docker and run `npm ci`, `npx wrangler --version`, and `npx supabase --version` locally. Authenticate Wrangler privately with `npx wrangler login` and verify the account with `npx wrangler whoami`. Local Wrangler authentication, Cloudflare Builds credentials, and runtime secrets are separate; use narrowly scoped credentials and never place tokens in the repository or chat.
- Add the hosted Project URL and anon/publishable key as encrypted runtime secrets on each Worker. `APP_ORIGIN` is a server-only variable configured separately for each Worker in `wrangler.jsonc`; local `.env` and `.dev.vars` must use local credentials and the local origin. Verify `.env` and `.dev.vars` are ignored by Git.
- Install the Cloudflare Workers & Pages GitHub App with access to this repository only. Configure production Builds for the repository root, `master`, Node `22.14.0`, `npm run build`, and `npx wrangler deploy`; disable Preview Builds. Obtain explicit owner approval before merging a PR to `master`, since that triggers a production deploy.
- The release path is feature branch → PR → protected `master` merge → Cloudflare production build/deploy. Run lint, `astro check`, and the local smoke, access and browser tests manually before merge, and apply any new migration first (see [Database changes before a merge](#database-changes-before-a-merge)). This plan adds no independent review or automatic lint/type-check/smoke gates; Cloudflare's build must succeed. Keep preview manual and deploy only reviewed, trusted code. Preview shares production users and data; use owned disposable accounts and no destructive tests.

### Manual verification and preview

Before merging a trusted PR, run lint, type checking, and the smoke, access and browser tests manually. There are no automated lint, type-check, test, or independent-review merge gates; Cloudflare's build must succeed for deployment.

```powershell
npm run lint
npx astro check
npm run dev -- --host 127.0.0.1
```

In a second terminal, with local Supabase running and email confirmation disabled:

```powershell
$env:BASE_URL = 'http://127.0.0.1:4321'
npm run smoke
```

The smoke script creates users and must only target local Supabase. For confirmation testing, temporarily enable confirmation in local `supabase/config.toml`, use the local email inbox, verify that GET does not consume the link and the explicit confirmation POST does, test invalid/expired/reused links and cross-origin POST rejection, then restore the smoke baseline. Never run this script against hosted Supabase.

Then run the [access and browser tests](#access-and-browser-tests).

Manual preview build and deploy (PowerShell; verify the target and secret names first):

```powershell
$env:CLOUDFLARE_ENV = 'preview'
npm run build
npx wrangler deploy --dry-run
npx wrangler deploy
```

For a production preflight only, clear preview selection, build the default target, and dry-run; routine production deployment is performed by Workers Builds after the approved PR merge:

```powershell
Remove-Item Env:CLOUDFLARE_ENV -ErrorAction SilentlyContinue
npm run build
npx wrangler deploy --dry-run
```

### Database changes before a merge

Merging deploys the code but does not apply migrations, and preview and production share one hosted database. If a PR adds a migration, the owner applies it before deploying the preview or merging, after checking that the currently deployed version works with it. The owner links the Supabase CLI to the hosted project privately. These two commands only read, so an agent may run them too:

```powershell
npx supabase migration list --linked
npx supabase db push --dry-run --linked
```

If the dry run lists exactly the expected migrations, the owner, never an agent, applies them:

```powershell
npx supabase db push --linked
```

Never reset the hosted database or run `supabase config push`.

### Recovery and limitations

If a production build is wrong, stop pushes and disable/disconnect production Builds first; confirm pending builds cannot redeploy. After human approval, inspect versions with `npx wrangler deployments list` and `npx wrangler versions list`, then use `npx wrangler rollback <version-id>`. Fix the source before reconnecting Builds. Worker rollback does not undo Supabase users, data, email, SMTP, or auth settings; restore those separately from the owner's recorded settings. For missing confirmation email, check sender-domain verification, SMTP delivery logs, provider quotas, and Supabase rate limits; only use an inbox you control.

If a deployed service worker is faulty, rolling back the Worker is not enough: browsers keep the installed one. Deploy a replacement `sw.js` that deletes its storage and unregisters itself.

Sharing is not implemented yet. Behavior on iPhone is unverified.

## Smoke test

`scripts/smoke.mjs` is a dependency-free Node script. Its default mode walks the auth flow (sign-up, sign-in, protected page, sign-out) against Astro's local dev server and local Supabase with email confirmation disabled:

```powershell
# Terminal 1
npx supabase start
npm run dev -- --host 127.0.0.1

# Terminal 2
$env:BASE_URL = 'http://127.0.0.1:4321'
npm run smoke
```

The default mode creates accounts and must never target the shared hosted project or a public Worker. Use the local inbox and separate confirmation scenarios for testing verified-email signup.

To check the Cloudflare Worker's cross-origin confirmation rejection headers, build the app and start Wrangler locally in Terminal 1, then run the header-only mode in Terminal 2. This sends one rejected request and does not create an account:

```powershell
# Terminal 1
npm run build
npx wrangler dev --local --ip 127.0.0.1 --port 8787

# Terminal 2
$env:BASE_URL = 'http://127.0.0.1:8787'
$env:SMOKE_WORKER_HEADERS_ONLY = '1'
npm run smoke
```

Keep Wrangler in local mode; never run this check against a hosted or public Worker.

> **Note:** this script exists primarily to guard the development of the starter itself — it is a fast sanity check that dependency upgrades did not break the build, the Cloudflare adapter or the Supabase auth flow. It does not cover dogs, vaccinations or offline use; the access and browser tests below do. There is no unit test framework.

## Access and browser tests

Both need Docker and a running local Supabase with email confirmation disabled. They create accounts, dogs and vaccinations, so they refuse to run against anything but local addresses. Never point them at the hosted project or a public Worker.

`npm run test:access` checks the database rules with two accounts and an anonymous visitor. With `BASE_URL` set to a running local app, started with `npm run dev -- --host 127.0.0.1`, it also checks the app's API:

```powershell
$env:BASE_URL = 'http://127.0.0.1:4321'
npm run test:access
```

`npm run test:e2e` builds the app, serves it with Wrangler on port 4331 and tests it with Playwright: managing dogs and vaccinations, reminders, saved data, signing out, installation and opening offline. A second copy on port 4332 uses an unreachable Supabase address, to test an outage. The build reads `.dev.vars`, which must point to local Supabase. Install the browser once:

```powershell
npx playwright install chromium
npm run test:e2e
```

Local Supabase allows 30 sign-ins per 5 minutes, so wait a few minutes if repeated runs start failing at sign-in. Service workers are blocked in all browser tests except those for opening offline, because they hide requests from Playwright's `page.route()`.

## Continuous deployment

Cloudflare Workers Builds is the sole automatic deployment path: a trusted PR merge updates protected `master`, then Cloudflare builds and deploys the production Worker. GitHub Actions is disabled, no Actions workflows are included, lint, type-check, smoke, access and browser tests are run manually before merge, and new migrations are applied by the owner.

## License

MIT
