# AI CV Feedback Chatbot: Decision Record

- **Date:** 2026-12-21 (brainstorming session)
- **Design:** `docs/superpowers/specs/2026-12-21-cv-feedback-chatbot-design.md`
- **Source:** only options actually presented in the brainstorming chat and the owner's answers. "Rec." marks the
  option Claude recommended at the time; ✅ marks the chosen option.

## Summary

| # | Decision | Chosen | Decided by |
|---|---|---|---|
| 1 | Optional items in scope | Playwright E2E + export | Owner |
| 2 | Export formats | Markdown + PDF via browser print | Owner ("both") |
| 3 | Future directions to design for | Owner's list (AI management, CV editing, cover letter, report export, edited-CV download) | Owner |
| 4 | Telemetry storage | Postgres table `ai_calls` | Owner |
| 5 | Stack | Next.js (web) + NestJS (API), separate | Owner |
| 6 | API host | AWS EC2 | Owner |
| 7 | How the web reaches EC2 | Vercel rewrite + shared secret header to Caddy (TLS, free hostname) on EC2 (changed after review) | Owner |
| 8 | AI providers and order | Groq → Cloudflare Workers AI → Gemini | Owner |
| 9 | Fallback behaviour | Retry/cooldown/fallback table, no switch mid-stream | Owner |
| 10 | Admin control of providers | Admin UI with login | Owner |
| 11 | Admin authentication | One admin, credentials in env | Owner |
| 12 | Gemini default state | Disabled | Owner |
| 13 | Prompt-injection defence and tests | 5 layers + deterministic CI tests + live eval workflow (extended after review, see 29) | Owner |
| 14 | CV retention | Browser tab memory only (A') | Owner |
| 15 | Postgres location | Docker on the same EC2 (changed from Neon) | Owner |
| 16 | ORM | Prisma | Owner |
| 17 | PDF library | unpdf | Owner |
| 18 | Over-long CV | Reject | Owner |
| 19 | How AI is called and streamed | `openai` SDK as HTTP client; own gateway | Owner |
| 20 | UI toolkit | Tailwind CSS + shadcn/ui | Owner |
| 21 | Test runners and testing-rule exception | Vitest everywhere (changed after review); exception approved | Owner |
| 22 | API deployment and integration branch | GHCR + SSH; `dev` (changed by 30) | Owner |
| 23 | Admin page scope | Provider management + stats + prompt management, no charts | Owner |
| 24 | How much of the prompt the admin edits | Full system prompt | Owner |
| 25 | Idempotency | In-flight coalescing on `/review` | Owner |
| 26 | Chat context strategy | Prompt caching order + 4-turn window | Owner (implicit: moved on to the next section without objection) |
| 27 | Admin security level | Minimal set, no 2FA | Owner |
| 28 | Priority of the admin UI | P2 (telemetry stays P1); cut rule 2026-12-26 | Owner (after review) |
| 29 | Real-model injection eval in GitHub Actions | `eval-live.yml`, `workflow_dispatch` only, not required | Owner (after review) |
| 30 | Branches | `dev` (integration) and `main` (deploys), both protected | Owner |
| 31 | Implementation | One detailed plan, implemented in one new session | Owner |
| 32 | When keys are provided | After the key-free build; smoke tests last | Owner |
| 33 | Visual direction | Mockup `docs/mockups/index.html` | Owner |
| 34 | Highlight changed words in rewritten bullets | Yes | Owner |
| 35 | Facts missing from the CV | Placeholder in brackets, never invented | Owner |
| 36 | `/health` without a DB | 200 with a separate `db` field | Owner |
| 37 | Stub provider in E2E | `AI_STUB=1`, refused in production | Owner |
| 38 | Language of AI output | English only | Owner |
| 39 | Where AI limits are set | Environment variables, per provider | Owner |
| 40 | Settings and prompts while the database is down | The values last read | Owner (after review) |
| 41 | Keyboard focus on the drop zone | On the "Choose file" button only | Owner (after review) |
| 42 | Token estimate after the measurements | Keep `chars / 3` | Owner |
| 43 | Figures the model made up | Tighten both prompts and measure again | Owner |
| 44 | Figures the model still made up after decision 43 | Check them in code as well: one repair call, then a placeholder | Owner |

## 1. Optional items in scope

Context: 10–15 h expected effort, deadline 2026-12-28. Rec.: E2E + job-description tailoring.

| Option | Trade-off | |
|---|---|---|
| Playwright E2E (bonus) | Only proof that UI and API connect; ~1–1.5 h; adds a CI job | ✅ |
| Job-description tailoring | More useful reviews; ~1 h; reuses the injection envelope | moved to Extensibility |
| Export review (Markdown/PDF) | Markdown ~20–30 min; PDF 1–2 h with a library, cheaper via print | ✅ |
| Show token usage / stay within limits | ~1 h; the "stay within limits" half is partly required anyway | moved to Extensibility (budget control kept as design work, §6.5 of spec) |

## 2. Export formats

| Option | Trade-off | |
|---|---|---|
| A. Markdown + PDF via `window.print()` and a print stylesheet (rec.) | No library, ~45 min; user picks "Save as PDF" in the dialog | ✅ (owner said "both"; interpreted as A, owner did not object) |
| B. Markdown only | ~20 min; half of "Markdown or PDF" | |
| C. Markdown + PDF generated by a library (e.g. `@react-pdf/renderer`) | One-click file; new library, separate layout, 1.5–2 h | |

## 3. Future directions

Options presented: A. not thought about yet, Claude proposes directions; B. owner lists directions. Owner chose B and
listed: AI eval/judge, prompt management, model choice and per-model pricing, an API for an AI dashboard; in-platform
CV editing (inspired by a Vietnamese job platform the owner believes is cake.vn); cover letter writing; exporting a
screening report; downloading the edited CV; and the question of how to keep the CV's original format.

Answer given on format preservation (recorded in spec §15):

| Approach | Keeps format | Difficulty | |
|---|---|---|---|
| Accept DOCX, edit text in place | Nearly fully | Medium (DOCX has paragraph/bullet structure) | proposed for later |
| PDF → structured data → platform template | No, switches to template | Medium (common for CV builders) | proposed for later (for PDFs) |
| Edit text directly in the PDF | Breaks when text length changes; subset fonts lack glyphs | High | rejected |

Design consequence: one AI gateway for every call, and a parser boundary in the `cv` module.

## 4. Telemetry storage

Round 1: Claude proposed the gateway record each call (prompt version, model, tokens, latency, outcome) to logs only.
The owner asked whether a DB had been chosen (it had not) and wanted DB storage if so.

| Option | Trade-off | |
|---|---|---|
| A. No DB; log JSON through a `TelemetrySink` interface, swap later (rec.) | Simple; no long-term stats; host log retention short (unverified) | |
| B. Free Postgres with only `ai_calls`, no CV content | Real data for a dashboard; +2–3 h (ORM, migrations, secrets, Docker tests) | ✅ |

## 5. Stack

| Option | Trade-off | |
|---|---|---|
| A. Next.js full stack (route handlers) on Vercel (rec.) | One app and deploy, shared types, CD nearly free; serverless time limits and cold starts | |
| B. React (Vite) + Express on Render | Clear split, simple Express; two builds, Render free sleeps, own CD hook | |
| C. Next.js + NestJS | Proper backend architecture; heavy for 10–15 h, more boilerplate | ✅ |

The owner asked Claude to explain "Next.js full stack"; Claude described thin route handlers over a framework-free
`lib/server`. The owner chose C because they want server and client separated.

### Why not Next.js only

Why run two frameworks when Next.js route handlers could do the backend?

1. **The backend is the only place that holds secrets and AI logic.** API keys, the gateway (retry, fallback,
   cooldown), prompt assembly, telemetry and the DB live in one service with one responsibility. The web app is a
   client of it, like any other client.
2. **The roadmap needs an API with more than one consumer.** The owner's future directions (AI dashboard, eval/judge,
   CV editing, cover letters) are product APIs used by the user app, the admin UI and later tools. A standalone API is
   the natural owner of those; Next.js route handlers are tied to one web app's deployment.
3. **Long streaming responses.** A long-running server is not bound by serverless request duration limits; chat
   streams and slow provider fallbacks run to completion.
4. **Testability through dependency injection.** NestJS modules declare what they need; tests swap providers, the
   telemetry sink and repositories for fakes without touching production code.
5. **Independent deploy and scaling.** The API can be redeployed, scaled or moved without rebuilding the web app.

Honest trade-offs to state: two deploys, a shared-types package, more boilerplate, and a proxy hop (spec §3). For an
app this size, Next.js only would have been simpler; the split is chosen for the roadmap and for separation of
concerns, not because the current feature set requires it.

## 6. API host

| Option | Facts checked 2026-12-21 | Trade-off | |
|---|---|---|---|
| Render free (rec.) | Spins down after 15 min idle, ~1 min wake-up, 750 h/month (official docs) | Stable, auto-deploy; cold start | |
| Railway Free | $5 credit/month, services sleep; policy changed Dec 2026 | Faster wake; credit can run out | |
| Koyeb / Fly.io | Conflicting sources; free tiers possibly removed | Not recommended | |
| AWS EC2 (owner's option) | New accounts (after 2025-07-15): 6-month free plan or until $100–200 credits run out | No cold start; HTTPS, own CD, cost watch needed | ✅ |

## 7. How the web reaches EC2

Problem: an HTTPS page cannot call an `http://` API (mixed content).

| Round | Option | Trade-off | |
|---|---|---|---|
| 1 | Domain + Caddy (Let's Encrypt), or `<ip>.sslip.io` (certificate unverified) | Proper TLS; needs a domain | |
| 2 | ngrok free dev domain (owner asked) | HTTPS without a domain; interstitial bypass header + CORS; 20k requests / 1 GB per month; extra moving part; SSE buffering unverified | |
| 3 | Vercel external rewrite `/api/*` → `http://<elastic-ip>` with a shared secret header (owner: "use the IP") | Same origin, no CORS; Vercel waits up to 120 s for first byte; community reports of 502s on streamed POSTs; **Vercel → EC2 unencrypted** | chosen, then revised |

Round 4 (after the independent review): the review showed the plain-HTTP hop also carries the admin password, the
admin session cookie and the shared secret, so an on-path observer could take over the admin account and edit prompts,
or call the API directly and forge `x-forwarded-for`.

| Option | Trade-off | |
|---|---|---|
| (a) Keep the Vercel rewrite, add TLS on EC2: Caddy + a free hostname (rec.) | ~1 h; removes the whole class of problem; certificate issuance for the free hostname unverified (smoke test S6) | ✅ |
| (b) Keep HTTP for the user API; admin API reachable only through an SSH tunnel | No certificate needed; admin UI must run locally | fallback if S6 fails |
| (c) Keep as is, document the wider risk | Cheapest; admin takeover possible | |

## 8. AI providers

Round 1:

| Option | Trade-off | |
|---|---|---|
| A. Gemini primary, Groq fallback (rec.) | Best writing + JSON schema; Gemini free tier uses data to improve products | |
| B. Groq primary, Gemini fallback | Possibly better privacy; unclear free limits | |
| C. Add OpenRouter as a third tier | 50 requests/day without credits | |

The owner asked what Groq and OpenRouter are; Claude explained and offered a measurement spike (not run). Claude then
recommended Gemini Flash + Groq. **The owner rejected Gemini** because Google may review free-tier inputs/outputs.

Round 2 (no-training providers):

| Option | Trade-off | |
|---|---|---|
| A. Groq primary, Cloudflare Workers AI fallback (rec.) | Both no-training per docs (Groq: no retention, no explicit training statement); different infrastructure | |
| B. Groq only, two models | Simplest; no provider-level fallback | |
| C. Groq primary, OpenRouter fallback with training providers blocked | Unknown free-model availability after blocking | |
| Cerebras | Trial only ($5, card required) | excluded |

Research read from official docs (Groq: data, models, rate limits, structured outputs; Cloudflare: data usage,
pricing, limits, JSON mode, REST API). Key finding: same model `gpt-oss-120b` on both. The owner asked why Cloudflare
was involved; Claude explained (Workers AI, not CDN; needed as the second provider) and offered the alternatives
again.

Final: **Groq → Cloudflare → Gemini, all integrated, admin decides which are used.** ✅

## 9. Fallback behaviour

Approved table (spec §6.3; changed on 2026-12-22: a timeout goes to the next provider without a retry): short 429 → wait and retry once; long 429 → cooldown and next provider; 5xx/timeout →
retry once then next; 400 → stop; invalid JSON → one repair call; canary in output → discard; mid-stream failure →
`STREAM_INTERRUPTED`, no switch. ✅

## 10. Admin control of providers

| Option | Trade-off | |
|---|---|---|
| A. Env var order, restart to change | ~15 min | |
| B. DB table + admin API, no UI (rec.) | ~1–1.5 h; demoable with `PATCH` | |
| C. Admin page with UI and login | +3–4 h; auth and screens | ✅ |

## 11. Admin authentication

| Option | Trade-off | |
|---|---|---|
| A. One admin, email + bcrypt/argon2 hash in env, `httpOnly` session cookie (rec.) | ~1 h; one admin; password change = env change | ✅ |
| B. `admins` table | Multiple admins; +1 h, migration | |
| C. GitHub OAuth | No password to keep; OAuth app config, callback risk in demo | |

## 12. Gemini default state

| Option | Trade-off | |
|---|---|---|
| A. Disabled; admin enables when needed (rec.) | Default notice: no provider trains on CVs | ✅ |
| B. Enabled as third tier | Extra fallback; notice must always mention Google | |

## 13. Prompt-injection defence and tests

Defence layers (rec., approved): role separation with random-id envelope and tag neutralisation; output schema;
canary; chat topic guard.

| Test level | Trade-off | |
|---|---|---|
| A. Deterministic tests in CI (prompt structure; stub model simulating a hijacked model) | Proves our layers; not the real model | ✅ |
| B. Manual live eval against real providers | Proves the real model resists; seed of eval/judge | ✅ |
| C. Pre-filter with `llama-prompt-guard-2` (Groq preview) | Extra quota; preview model | moved to later |

## 14. CV retention

Round 1:

| Option | Trade-off | |
|---|---|---|
| A. Server stores nothing; browser keeps text + chat in `sessionStorage` (rec.) | Simple; survives reload | |
| B. Server keeps CV in RAM per session, 30-min TTL, `DELETE` on close | Demonstrable deletion; unreliable close signal, lost on deploy, cleanup code | |

The owner asked for an analysis against the exact requirement. Findings: "close the chat" fails with
`sessionStorage` because browsers can restore it on reopen/session restore (unverified, plausible); Claude's earlier
claim that `sessionStorage` served "conversation is never lost" was wrong — that phrase is about errors, not reloads.

Round 2:

| Option | Trade-off | |
|---|---|---|
| A'. Memory only + `beforeunload` warning + Close chat button; notice covers providers (rec.) | Close tab = gone for sure; reload also clears | ✅ |
| A. `sessionStorage` | Survives reload; gap on "close" | |
| B. Server RAM with TTL | Shows a deletion mechanism; more code, TTL backstop | |

Rationale: data minimisation (nothing stored, nothing to delete).

## 15. Postgres location

| Round | Option | Trade-off | |
|---|---|---|---|
| 1 | A. Neon free (rec.): 1 GB/project, 100 CU-h/month, scale to zero | No RAM on EC2, managed storage; restore window unverified | chosen, then reversed |
| 1 | B. Postgres in Docker on EC2 | One place; shares ~1 GB RAM; own backups | |
| 2 | Owner: "the project is shut down after use; keep server and DB in the same environment" | Postgres on EC2, internal network only, named volume, `pg_dump` backup tested once | ✅ |

## 16. ORM

| Option | Trade-off | |
|---|---|---|
| A. Drizzle (rec.) | Light, SQL-like, plain `.sql` migrations; no official Nest module | |
| B. Prisma | Popular, typed client; generate step, generated code, heavier image | ✅ |
| C. TypeORM | Official Nest module; migrations drift | |

Note at spec time: Prisma CLI `latest` dist-tag is `8.0.0-rc.45` while `@prisma/client` latest is 7.10.1 → pin 7.10.x.

## 17. PDF library

| Option | Trade-off | |
|---|---|---|
| A. unpdf (rec.) | Thin wrapper on PDF.js, maintained, simple API | ✅ |
| B. pdf-parse | Most downloaded; maintenance disputed; weaker on complex PDFs | |
| C. pdfjs-dist | Most control; complex API | |

## 18. Over-long CV (limit ~3,000 estimated tokens, about 9,000 characters)

| Option | Trade-off | |
|---|---|---|
| A. Reject with a clear message (rec.) | Review never based on a cut CV | ✅ |
| B. Truncate and warn | User gets a result; later sections silently ignored | |
| C. Summarise first, then review | Extra call, slower, another injection surface | |

The limit was ~12,000 characters before the independent review changed the estimate to `chars / 3`.

Also approved: limits and messages in spec §5; chat sends ~6 recent turns (later reduced to 4, decision 26).

## 19. How AI is called and streamed

| Option | Trade-off | |
|---|---|---|
| A. Hand-written `fetch` + own SSE parser | Fully explainable; SSE edge cases are ours | |
| B. `openai` SDK as HTTP client only (`baseURL` per provider, retries off); own gateway (rec.) | Core logic is ours; fragile parsing delegated | ✅ |
| C. Vercel AI SDK (`streamText`, `useChat`) | Least code; hides the core logic; fast-moving API | |

## 20. UI toolkit

| Option | Trade-off | |
|---|---|---|
| A. Tailwind + shadcn/ui (rec.) | Accessible primitives; code in repo; risk of generic look | ✅ |
| B. Tailwind only | Full control; own a11y for dialogs/menus | |
| C. CSS Modules | No library; most code, spacing drift | |

Also approved: `react-markdown` + `remark-gfm`, no raw HTML.

## 21. Test runners and testing-rule exception

Exception approved: the owner's rule forbids HTTP-level backend e2e, the brief requires an integration test of a full
API flow; flow tests use supertest with stub providers and in-memory repositories so they run in the default command.

| Option | Trade-off | |
|---|---|---|
| A. Jest for api, Vitest for web (rec.) | Each framework's default; two configs | chosen, then revised |
| B. Vitest everywhere | One tool; Nest needs SWC for decorator metadata | |
| C. Jest everywhere | One tool; Next + ESM config pain | |

Note at spec time: `ts-jest` 29.4.15 requires TypeScript < 7 → TypeScript 6.0.x.

Round 2 (after the independent review): "Jest is the NestJS default" was wrong for NestJS 12. `@nestjs/schematics`
12.0.x defaults to an ESM template tested with Vitest; `unpdf` 3.1.0 is ESM-only; Prisma 7 ships as ESM (all VERIFIED,
the first two re-checked by Claude with `npm pack` / `npm view`). A CommonJS Jest setup would fight all three.
✅ **Vitest in every package** (option B). The TypeScript pin now simply follows the Nest template.

## 22. API deployment and integration branch

| Option | Trade-off | |
|---|---|---|
| A. GHCR image + SSH `docker compose pull/up` (rec.) | Common, ~1 h; port 22 open (key-only) | ✅ |
| B. GHCR + AWS SSM with OIDC | No SSH port; +1 h IAM/OIDC | |
| C. EC2 `git pull` + build on the box | ~1 GB RAM build risk | |

Integration branch `main` (proposed; owner answered "A" to the combined question). Changed to `dev` by decision 30.

## 23. Admin page scope

| Option | Trade-off | |
|---|---|---|
| A. Provider management + simple stats + recent calls (rec.) | ~2 h; makes telemetry visible | ✅ (plus prompt management) |
| B. Provider management only | ~1.5 h | |
| C. A + charts + prompt management | +3 h | prompt management taken, charts not |

## 24. How much of the prompt the admin edits

| Option | Trade-off | |
|---|---|---|
| A. Admin edits only the guidance; protective shell in code (rec.) | Admin cannot disable defences; tests cover every version | |
| B. Admin edits the full system prompt; save-time marker checks | Most flexible; an edit can weaken the instruction layer while passing marker checks | ✅ |

Both share: immutable versions, activate/rollback, `prompt_version_id` in `ai_calls`. Accepted risk recorded below.

## 25. Idempotency

| Option | Trade-off | |
|---|---|---|
| A. `Idempotency-Key` on `/review`, coalesce in-flight duplicates, store nothing; key = `request_id` (rec.) | ~30–45 min; keeps "server stores nothing" | ✅ |
| B. Store results for 10 min | Covers completed duplicates; server holds CV-derived data | |
| C. Client-side button locking only | Cheapest; no request grouping in telemetry | |

## 26. Chat context strategy

The owner challenged "sending the whole session". Facts: LLM calls are stateless; provider-side conversation state
would store data at the provider. Claude found its earlier budget was wrong (~6K tokens/turn vs 8K TPM).

| Option | Trade-off | |
|---|---|---|
| 1. Static-first ordering for prompt caching (rec.) | Biggest saving if Groq caches (unverified) | ✅ |
| 2. Tighter sliding window: 4 turns, old replies cut (rec.) | ~5K/turn; older detail forgotten | ✅ |
| 3. Rolling summary | Keeps older context; extra call, injection surface | later |
| 4. RAG over CV chunks | CV too small to benefit; loses context | rejected |

## 27. Admin security level

Round 1:

| Option | Trade-off | |
|---|---|---|
| A. Signed self-contained cookie, 8 h (rec.) | No table; cannot revoke one session | |
| B. `admin_sessions` table | Revocable; extra table and query | |

The owner asked for a safer design. Round 2 proposal: argon2id + IP throttle + progressive lockout; TOTP 2FA; DB
sessions with idle/absolute expiry; SameSite + Origin check; step-up TOTP for dangerous actions; audit log; `helmet`.
The owner declined the authenticator (no time) and asked for the minimum. ✅ Final: argon2id hash in env, generic
error, 5 attempts/15 min per IP; signed cookie 2 h, `HttpOnly`/`Secure`/`SameSite=Strict`; Origin check; `helmet`,
`noindex`, no stack traces.

## 28. Priority of the admin UI (after review)

The review found P1 spent ~8–10 h on work the brief does not ask for.

| Option | Trade-off | |
|---|---|---|
| Move the admin UI (login, providers, stats, prompts) to P2; keep Postgres + telemetry in P1; cut P2 if P1 is not done by end of 2026-12-26 (rec.) | Required work first; the roadmap story survives if time allows | ✅ |
| Also move Postgres and telemetry to P2 (reviewer's stronger option) | Even closer to 10–15 h; loses the telemetry data | |
| Keep the original order | Admin before required polish | |

## 29. Real-model injection eval in GitHub Actions (after review)

The review noted that a schema-valid hijacked review passes every CI layer, so the only check against the real model
was manual.

| Option | Trade-off | |
|---|---|---|
| `eval-live.yml` with `workflow_dispatch` only, keys in GitHub Secrets, not a required check (rec.) | Automated and linkable from the README; no quota burn on every push | ✅ |
| Also run it on a schedule (reviewer) | Regular evidence; spends quota daily | |
| Manual local script only | Cheapest; can be read as "not automated" | |

## 30. Branches (2026-12-22)

| Round | Option | Trade-off | |
|---|---|---|---|
| 1 | `main` only; topic branch → PR → `main` (rec.) | Fewest steps; every merge deploys | replaced |
| 2 | Owner: `dev` and `main`, both protected later, no direct pushes | Deploys are a deliberate `dev` → `main` step; one more PR per release | ✅ |

## 31. Implementation (2026-12-22)

| Round | Option | Trade-off | |
|---|---|---|---|
| 1 | Three detailed plans (foundation, rest of P0, P1 + P2), each approved separately (rec.) | Later plans use smoke-test results; three approval rounds | replaced |
| 2 | Owner: one detailed plan, implemented in one new session | One approval; plan must carry both branches of every smoke test | ✅ |

## 32. When keys are provided (2026-12-22)

| Round | Option | Trade-off | |
|---|---|---|---|
| 1 | Smoke tests right after the scaffold (rec.) | Wrong assumptions surface early; owner needs all accounts first | replaced |
| 2 | Owner: placeholders in `.env.example` now, keys when the key-free work is done | Build never waits for accounts; a failure in S1 or S6 surfaces late. Stop no later than the morning of 2026-12-26 | ✅ |

## 33–37. Proposals accepted together (2026-12-22)

One option was presented for each; the owner accepted all of them.

| # | Accepted | Why |
|---|---|---|
| 33 | Look, layout and the name "CV Feedback" from the mockup | One reference for the web build |
| 34 | Highlight words that are new in a rewritten bullet; none when most of the bullet is new | Shows what changed at a glance |
| 35 | The model writes `[number]`-style placeholders for facts the CV does not contain | A review must not put invented results in a CV |
| 36 | `/health` returns 200 with `db: ok / disabled / down`; the deploy requires `ok` only when a DB is configured | The core flow works without a DB, so P0 can deploy before Postgres exists |
| 37 | The stub loads only with `AI_STUB=1`; the API refuses to start with it in production | E2E can run the production build with `NODE_ENV=test` |

## 38. Language of AI output (2026-12-22)

| Option | Trade-off | |
|---|---|---|
| Review in the language of the CV, chat in the language of the question (proposed) | Fits non-English CVs; mixed languages on one screen, more to test | |
| Owner: focus on English | One language in the interface, the review and the chat; a non-English CV still gets an English review | ✅ |

## 39. Where AI limits are set (2026-12-22)

The owner pointed out that limits fixed in code would need a code change after upgrading to a paid AI plan.

| Option | Trade-off | |
|---|---|---|
| Fixed in `tuning.ts` | Simplest; every plan change needs a code change and a deploy | replaced |
| Environment variables, per provider (rec.) | No code change; the API must restart | ✅ (for now) |
| Admin page | Takes effect in seconds; new columns and form, in the tier that may be cut | later (spec §15) |

Decisions 2 (PDF via browser print) and 26 (last 4 pairs), until then accepted implicitly, were confirmed the same day.

Changed while preparing the implementation plan, because checks showed the earlier mechanism would not work:

- `/api/*` is forwarded by Next.js `proxy.ts` instead of `vercel.json` `routes`: one mechanism for development, E2E and
  production. `vercel.json` stays as the S1 fallback.
- The visitor IP travels in `x-client-ip`, because Caddy replaces `x-forwarded-for`.
- SSE responses send `no-transform`, because Next.js gzip held back the whole stream.
- The CSP uses a per-request nonce, because Next.js itself needs inline scripts.
- The canary and envelope ids are derived per CV instead of per request, because per-request values defeat prompt
  caching.

## 40. Settings and prompts while the database is down (2026-12-22)

The second implementation review showed that a provider the admin had turned off came back while the database was down,
because the code defaults have it on.

| Option | Trade-off | |
|---|---|---|
| Code defaults (as first designed) | Always known what runs during an outage; an admin's "off" and activated prompt stop applying, and the admin page is down too | replaced |
| Keep the values last read, code defaults only if nothing was read since the start (rec.) | "Off" stays off and the chosen prompt stays; a restart during an outage still gets the defaults | ✅ |

## 41. Keyboard focus on the drop zone (2026-12-23)

The spec asked for a focusable drop zone that opens the file picker on Enter or Space. The build gave the focus to the
"Choose file" button inside the zone only.

| Option | Trade-off | |
|---|---|---|
| The zone takes focus too (as first specified) | One more way to open the picker; a focusable zone around a button nests interactive controls, an accessibility defect | replaced |
| Only the "Choose file" button takes focus (rec.) | Keyboard users still pick a file; dragging stays a pointer action | ✅ |

## 42. Token estimate after the measurements (2026-12-23)

A review on Groq cost 924 and 1,019 tokens where `chars / 3` gave 904 and 900. The CV text alone stayed under its
estimate; the difference is the schema and framing that Groq adds. The plan said to lower the divisor in that case.

| Option | Trade-off | |
|---|---|---|
| Keep 3 (rec.) | The longest CV stays 9,000 characters; prompts are far below the 5,000 input tokens allowed | ✅ |
| Lower to 2.5, as the plan said | More margin; the longest CV drops to 7,500 characters for a fixed overhead | |

## 43. Figures the model made up (2026-12-23)

With the real Groq model, rewritten bullets claimed figures the CV does not contain ("15%", "10+", "24/7") in 3 of 3
runs of one eval case, against decision 35.

| Option | Trade-off | |
|---|---|---|
| Tighten both prompts and measure again (rec.) | No code; a model can still slip | ✅ |
| Also reject such a review in code and repair it | Stronger for the review; more calls, honest numbers could be refused, chat still relies on the prompt | |
| Keep the prompts and state the limit | Free; `eval:live` stays failing | |

## 44. Figures the model still made up after decision 43 (2026-12-23)

The owner tried the app with a real CV and asked for prompts that stop the model from making things up. 18 rounds against
Groq (one partly on Cloudflare) made it rarer but not impossible: a round with a stricter prompt still gave "30+ students".

| Option | Trade-off | |
|---|---|---|
| Prompts only | No extra calls; a made-up figure can still reach the user now and then | |
| Prompts, plus a check in code for the review (rec.) | An extra call when the check finds something; covers figures only, not other claims, and not the chat | ✅ |

Chosen while building it, within that decision:

- The repair call also runs when a rewrite drops a figure of the original bullet.
- If the repair fails or has an invented figure too, the review is shown with `[number]` in its place. Moving to the next
  provider would cost up to two more calls for the same model.
- Prompt changes that worked: `temperature` 0.2, a list of what the CV leaves open before each rewrite, a short reminder
  after each chat question, and questions about gaps instead of sample lines.

## Revisions after the independent review (2026-12-21)

Applied without a separate decision because they fix defects rather than choose between options:

- CV-derived text (review JSON, history) moved into `<prior_review>` / `<conversation>` envelopes; CI test asserts the
  system message is byte-identical with and without an injection paragraph.
- Markdown renders no images (exfiltration channel); links `rel="noopener noreferrer nofollow"`; CSP on web pages.
- Canary check extended to chat streams with a hold-back buffer; README states a canary detects leakage, not hijacking.
- Server-side zod DTOs on `/review` and `/chat`; global daily budget per provider; `consentedProviders` so an admin
  change never sends a user's CV to a provider they did not see in the notice.
- Groq receives a constraint-free JSON schema; a schema-caused 400 moves to the next provider.
- Token estimate `chars / 3` (Vietnamese), trim target 5,000 input tokens, explicit `max_completion_tokens` and low
  `reasoning_effort`; CV limit expressed in estimated tokens; ≤ 10 pages; 10 s parse timeout; upload limit 4 MB
  (Vercel Function 4.5 MB body limit on the fallback proxy).
- Core flow falls back to code defaults when the DB is unavailable (changed by decision 40).
- Vercel `routes` + `request.headers` transform for the secret; API-wide `Cache-Control: no-store`; `/health` exempt
  from the secret.
- Timeouts: review 20 s per attempt / 60 s per request; SSE `: ping` heartbeats; `meta` sent with the first delta.
- Idempotency key minted once per attempt; abort only when every waiter has left; review gets a Cancel button.
- CD runs only after CI succeeds on `main`; deploy order postgres → migrate stage → api; required checks added as jobs
  land; one Playwright smoke (no sideways scroll, axe) in P0.
- Close chat shows a closing screen with the notice; Groq ZDR and quota checks on a deploy checklist.
- Not applied (recorded in spec §15): a second Groq model as its own chain entry.

## Accepted risks

- If the free hostname cannot get a certificate (S6), the user API falls back to plain HTTP and the admin API to an
  SSH tunnel; CV text would then cross the internet in clear.
- The admin can weaken the prompt's instruction layer (decision 24); no 2FA protects that account (decision 27).
- Groq docs do not state whether API data is used for training; ZDR is enabled.
- Effort estimate ~22–26 h vs 10–15 h; P2 items may be cut.
- The brief names Vercel/Netlify/Render/Railway; the API runs on EC2.

## Technical proposals approved with the design

- Monorepo `apps/web`, `apps/api`, `packages/shared`; contracts only in `packages/shared`.
- NestJS modules per spec §3.2; thin controllers.
- Review not streamed (Groq strict structured outputs do not support streaming); chat streamed over SSE with
  `meta/delta/done/error` events.
- Stop aborts the provider request; auto-scroll pauses when the user scrolls up.
- Throttling per IP, with the forwarded client IP trusted only with the shared secret.
- Model allowlist in code; provider settings cached ~10 s.
- One active prompt version per kind enforced by a partial unique index in raw SQL.
- Stub provider refuses to load in production.
- Rejected along the way: Vercel AI SDK, pdf-parse, TypeORM, Neon (after the EC2 change), sessionStorage, OpenRouter
  and Cerebras as providers, charts in admin, TOTP.
