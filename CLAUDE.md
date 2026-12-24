# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Always also check the global CLAUDE.md at `~/.claude/CLAUDE.md`: it defines behavioral rules (`~/.claude/rules/*.md`)
that apply across all projects.

integration-branch: dev

## Overview

An AI CV feedback chatbot. The user uploads a PDF CV, gets a structured AI review, then asks follow-up questions in a
streamed chat. An admin page manages AI providers and prompts and shows call statistics. Deadline **2026-12-28 23:59
Vietnam time**. The owner must be able to explain every line: where a library would hide the core logic (retry,
fallback, injection defence), write the code ourselves.

**Phase (as of 2026-12-24):** P0, P1 and P2 are built. Groq and Cloudflare have been tried with real keys (spec §17,
S2 to S5). The app is live at https://cv-feedback-ma.vercel.app; what is still unchecked there is in spec §17.
The plan's checkboxes show what is done.

## Read first

1. `docs/superpowers/specs/2026-12-21-cv-feedback-chatbot-design.md`: the design (canonical). §1 maps every brief
   requirement to a section; §16 has the P0/P1/P2 tiers and the cut rule; §17 lists smoke tests S1–S6, which run
   after the key-free build, once the owner has filled in the variables of `.env.example`.
2. `docs/superpowers/decisions/2026-12-21-cv-feedback-chatbot-decisions.md`: all decisions with rejected options.
3. `docs/superpowers/plans/2026-12-22-cv-feedback-chatbot.md`: the approved plan, task by task.
4. `docs/mockups/app.html`: approved UI mockup; the source of truth for look, layout and copy (`docs/mockups/index.html`
   shows it at phone and desktop widths).
5. `docs/handoff/` (local only, gitignored): latest session handoff, if present.

Claims marked **ASSUMPTION** in the spec are unverified until their smoke test passes. Keep every value that depends on
one in `apps/api/src/config/tuning.ts`.

## Stack

pnpm 11.6 workspace, Node 24, TypeScript 6.0. API: NestJS 12 (ESM), zod 4, unpdf, the `openai` package as HTTP client
only. Web: Next.js 16.5.3, React 19, Tailwind 4, shadcn/ui (Button and Dialog,
copied into `apps/web/src/components/ui/`) on Radix, react-markdown. Tests: Vitest 4.1, Testing Library, Playwright with
axe. Lint: oxlint (type aware) and Prettier. Database: Prisma 7.10 (pinned) on PostgreSQL 18, optional: provider
settings, prompt versions and call records.

## Layout

| Path | What is there |
|---|---|
| `packages/shared/` | The single copy of every contract: schemas, limits, error codes and their messages |
| `apps/api/src/ai/` | Provider adapters and the gateway (retry, cooldown, budget, fallback) |
| `apps/api/src/prompts/` | Prompt text and assembly (data envelopes, canary) |
| `apps/api/prisma/` | Schema, migrations (two constraints are written by hand) and seed |
| `apps/api/src/db/` | Database reads cached for 10 s (the last value kept while it is down), and the telemetry writer |
| `apps/api/src/admin/` | Admin sign-in and the admin API: providers, statistics, prompt versions |
| `apps/api/test/` | HTTP flow tests with stub providers; `apps/api/test/db/` needs Docker |
| `apps/web/src/features/` | One folder per part of the screen: upload, review, chat, session, privacy |
| `apps/web/src/proxy.ts` | Forwards `/api/*` to the API and sets the content security policy |
| `deploy/` | Images, the production and test Compose stacks, Caddyfile, `deploy/fallbacks.md` |
| `e2e/` | Browser journey against the containers |
| `apps/api/eval/` | Injection eval against real services: fixtures, checks, runner |
| `apps/api/smoke/` | Provider smoke tests (spec §17) with two fictional CVs; prints measurements, never content |
| `scripts/` | `scripts/dev.mjs`, `scripts/live.mjs` (behind `eval.mjs` and `smoke.mjs`), `scripts/docs-check.mjs` and `scripts/db-backup.sh` |

## Commands

```bash
pnpm dev              # API :3001 and web :3000; uses the stub when no provider key is set
pnpm test             # docs check, then all unit, flow and component tests; needs nothing running
pnpm lint
pnpm typecheck
pnpm build
pnpm test:db          # needs Docker: migrations, seed and queries on a real Postgres
pnpm eval:live        # calls the real AI services: needs keys and spends free quota
pnpm smoke:providers  # the same, for timings, token counts and limits; name a part to run it alone
pnpm test:e2e:smoke   # needs Docker; first run: pnpm --filter @cvf/e2e exec playwright install chromium
pnpm format
```

One test file: `pnpm build:shared`, then `pnpm --filter @cvf/api exec vitest run src/ai/gateway/policy.spec.ts`.

CI (`.github/workflows/ci.yml`) runs the jobs `checks`, `db` and `e2e`. The branch ruleset requires all three by those names.

## Rules that are easy to break

- Never redefine a schema, limit, error code or error message in an app; change `packages/shared`.
- CV text, questions and answers never reach disk, logs or telemetry. Tests assert this.
- Relative imports in `apps/api` and `packages/shared` end in `.js`; in `apps/web` they have no extension.
- The core flow must work without a database: settings and prompts fall back to code defaults, or once read to the
  last values read; telemetry goes to the logger.
- In `apps/web/src/proxy.ts`, set the path of the API URL; never resolve a request path against it, or `//host` would
  receive the secret.
- Model output is rendered only through `apps/web/src/components/ui/markdown.tsx` (no HTML, no images).
- Don't read, create or print real env files; a hook blocks shell commands that name them. Only `scripts/dev.mjs` and `scripts/live.mjs` load
  one. `.env.example` is the only env file in git, and `pnpm test` checks it against the README table and `tuning.ts`.
- Scan the outgoing diff for keys and tokens before every push.

## Testing

New behaviour is written test-first, and each test pins an exact value. Component tests query by role and visible text.
API tests use `StubAdapter` (`apps/api/src/ai/adapters/stub.ts`): a directive such as `[[stub:groq=503]]` in any
message makes that provider fail (`429`, `503`, `hang`, `badjson`, `fence`, `canary`, `cut`). Flow test helpers are in
`apps/api/test/helpers.ts`.

## Docs and git conventions

- Committed documents are in **English** under `docs/`. Vietnamese copies live only in `docs-vi/` (gitignored); if
  they conflict, English wins. Handoffs go in `docs/handoff/` (gitignored, English).
- Topic branch → PR → `dev`. Open a PR from `dev` to `main` only when the owner asks; merging it deploys. Never push
  directly to `dev` or `main`.
- Commit scope: the area changed, such as `shared`, `api`, `ai`, `web`, `e2e` or `deploy`.
  Only `.env.example` is committed; every other `.env*` is gitignored.
