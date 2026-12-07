# OmniLife OS

A personal operating system: one dashboard for learning, finances, projects, calendar, events, skills and hobbies, with an AI command bar (⌘K / Ctrl+K) that turns plain sentences ("I paid rent and studied React for 2 hours") into database changes.

## Stack

- Next.js 16 (App Router, `src/proxy.ts` for session checks), React 19, TypeScript
- Tailwind CSS 4 with shadcn-style primitives
- Supabase Auth and Supabase Postgres, accessed through Prisma 7 (`@prisma/adapter-pg`)
- AI SDK v7, using an OpenAI-compatible endpoint (NVIDIA-hosted `z-ai/glm-5.1` by default)

## Setup

```bash
npm install
```

Create `.env.local`:

```bash
# Database (Supabase Postgres)
DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE"
DIRECT_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE"   # optional, used by db:check

# Supabase Auth
NEXT_PUBLIC_SUPABASE_URL="https://YOUR-PROJECT.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="..."
NEXT_PUBLIC_SITE_URL="http://localhost:3000"   # base for links in auth emails; set it to your production URL on Vercel

# AI chat
NVIDIA_API_KEY="..."   # or OPENAI_API_KEY

# Cron endpoints refuse every request unless this is set
CRON_SECRET="a-long-random-string"
```

Apply the schema, check the connection, and start the app:

```bash
npx prisma migrate deploy
```

```bash
npm run db:check
```

```bash
npm run dev
```

Open http://localhost:3000 and create an account. Row-level security policies for Supabase are in `supabase/rls-policies.sql`.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit tests; service tests too when `TEST_DATABASE_URL` is set |
| `npm run db:check` | Test that `DATABASE_URL` / `DIRECT_URL` accept connections |

## Tests

Service tests (finances, learning, auth user records) run against a real Postgres database named by `TEST_DATABASE_URL`. They empty every table first, so point it at a throwaway database, never your real one. Without it, only the pure unit tests run.

```bash
DATABASE_URL="postgresql://postgres@localhost:5432/omnilife_test" npx prisma migrate deploy
```

```bash
TEST_DATABASE_URL="postgresql://postgres@localhost:5432/omnilife_test" npm test
```

## How money and progress work

- Amounts are stored as `DECIMAL(14,2)`. Do arithmetic with the helpers in `src/lib/money.ts`, not plain numbers.
- Marking a bill paid or logging an income payment records a ledger transaction and updates the account balance, unless you untick the option. Paying a recurring bill creates the next one.
- Each unit has a 0–100% progress; a learning path's progress is the average of its units. Study sessions and journal entries belong to a learning path.
- All of this lives in `src/lib/finance-service.ts` and `src/lib/learning-service.ts`, which both the pages and the AI tools use.

## Sign-in and email links

Supabase Auth handles accounts. The app adds:

- Sign up with email confirmation, and a "Resend confirmation email" button when someone tries to sign in before confirming.
- Forgot password (`/forgot-password`) → emailed link → `/reset-password`.
- After sign-in, people return to the page they were trying to open (`/login?next=...`, same-site paths only).

Every emailed link lands on `/auth/confirm`, which signs the person in and sends them on. For these links to work:

1. Set `NEXT_PUBLIC_SITE_URL` in Vercel to the production URL (e.g. `https://your-app.vercel.app`). Without it the app uses the address the person is on, which is right for previews but not for links sent from a deployment URL behind Vercel's login.
2. In Supabase → Authentication → URL Configuration, set the Site URL to the same address and add `https://your-app.vercel.app/auth/confirm` (and `http://localhost:3000/auth/confirm` for local work) to the Redirect URLs. Supabase ignores redirect targets that aren't listed.
3. Links use PKCE by default, so they must be opened in the browser that requested them. To make them work on any device, change the email templates (Authentication → Email Templates) to link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/` for sign-up and `...&type=recovery&next=/reset-password` for password reset; `/auth/confirm` accepts both forms.

If a Supabase account is deleted and recreated with the same email, the person's existing data is moved to the new account once the new email is confirmed.

## Scheduled jobs

`vercel.json` schedules two cron routes (times are UTC). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.

- `/api/cron/daily-rollover`: marks unpaid bills past their due date as `OVERDUE`.
- `/api/cron/morning-briefing`: returns today's bills, assignments and overdue totals.

## Key paths

- `src/app/` — pages, server actions (`src/app/actions/`), API routes
- `src/app/api/chat/route.ts` — AI chat endpoint (streams UI messages, multi-step tool use)
- `src/lib/ai-tools.ts` — the tools the AI can call, bound to the signed-in user
- `src/app/(app)/` — signed-in pages, laid out with the sidebar and AI bar; `src/app/(auth)/` — sign-in pages without them
- `src/app/actions/auth.ts` — sign up, sign in, resend, password reset, sign out
- `src/app/auth/confirm/route.ts` — where emailed links land
- `src/lib/auth.ts` — `getCurrentUser()` / `getCurrentUserOrNull()`; creates the `User` row on first sign-in
- `src/lib/auth-routes.ts` — which routes are public, safe `next` redirects, notice messages
- `src/lib/db.ts` — Prisma client
- `src/proxy.ts` — refreshes the session; sends signed-out visitors to `/login` and signed-in ones away from the sign-in pages; API routes get a 401
- `src/components/layout/ai-command-bar.tsx` — the AI command bar
- `prisma/schema.prisma` — data model
- `docs/` — architecture notes and user journeys
