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
NEXT_PUBLIC_SITE_URL="http://localhost:3000"   # used in confirmation emails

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

Service tests (finances, learning) run against a real Postgres database named by `TEST_DATABASE_URL`. They empty every table first, so point it at a throwaway database, never your real one. Without it, only the pure unit tests run.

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

## Scheduled jobs

`vercel.json` schedules two cron routes (times are UTC). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.

- `/api/cron/daily-rollover`: marks unpaid bills past their due date as `OVERDUE`.
- `/api/cron/morning-briefing`: returns today's bills, assignments and overdue totals.

## Key paths

- `src/app/` — pages, server actions (`src/app/actions/`), API routes
- `src/app/api/chat/route.ts` — AI chat endpoint (streams UI messages, multi-step tool use)
- `src/lib/ai-tools.ts` — the tools the AI can call, bound to the signed-in user
- `src/lib/auth.ts` — `getCurrentUser()` / `getCurrentUserOrNull()`
- `src/lib/db.ts` — Prisma client
- `src/proxy.ts` — redirects signed-out visitors to `/login`; API routes get a 401
- `src/components/layout/ai-command-bar.tsx` — the AI command bar
- `prisma/schema.prisma` — data model
- `docs/` — architecture notes and user journeys
