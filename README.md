# CV Feedback

[![ci](https://github.com/quangtienngo661/cv-chatbot/actions/workflows/ci.yml/badge.svg)](https://github.com/quangtienngo661/cv-chatbot/actions/workflows/ci.yml)

Upload a PDF CV, get a structured AI review, then ask follow-up questions in a streamed chat.

**Deployed URL:** https://cv-feedback-ma.vercel.app

![The review screen: a verdict, strengths and things to fix](docs/images/review.png)

The screenshot uses a fictional CV and the built-in stub in place of a real AI service.

## What it does

- Reads the text of a PDF CV (up to 4 MB, about 3 pages) in memory. Scans and empty files are refused with a reason.
- Returns a verdict, three strengths, three fixes and rewritten bullet points, with the new words marked.
- Streams answers to follow-up questions, with Stop, Retry and Continue.
- Sends the CV only to the AI services named in the privacy notice. The CV is kept in the browser tab and is never
  written to disk, logs or a database.
- Postgres keeps the provider settings, the prompt versions and one record per call to an AI service (never the text).
  Without it the app still reviews and chats, on the defaults in the code. If it goes down later, the settings and
  prompts last read stay in use.
- Moves on to the next AI service when one is down, rate limited or out of daily quota.
- Downloads the review as Markdown, or saves it as PDF.
- An admin page at `/admin` turns AI services on and off and orders them, shows the last 24 hours of calls, and keeps
  versions of the two prompts.

## Run it

You need Node 24, pnpm 11 (`corepack enable`) and no API key: without one, a stub stands in for the AI services.

```bash
git clone https://github.com/quangtienngo661/cv-chatbot.git
cd cv-chatbot
pnpm install
pnpm dev
```

Then open http://localhost:3000. To use real AI services, copy `.env.example` to `.env`, fill in the keys and restart
`pnpm dev`.

| Command | What it does | Needs |
|---|---|---|
| `pnpm dev` | Starts the API on 3001 and the web app on 3000 | Nothing |
| `pnpm test` | Unit, flow and component tests, and the check of this file | Nothing |
| `pnpm lint` | Lint with type information | Nothing |
| `pnpm typecheck` | Type check of every package | Nothing |
| `pnpm build` | Builds every package | Network, for the web font |
| `pnpm test:e2e` | The whole browser journey, admin pages included, at 360 px and 1280 px against the built apps | Docker, and once `pnpm --filter @cvf/e2e exec playwright install chromium` |
| `pnpm test:e2e:smoke` | The short part of it: upload, review, chat, stop and close | the same |
| `pnpm test:db` | Migrations, seed and queries on a real Postgres | Docker |
| `pnpm eval:live` | Sends CVs with injected instructions to the real AI services and checks the reviews | A provider key |
| `pnpm smoke:providers` | Measures timings, token counts and limits of Groq and Cloudflare | Both keys |
| `pnpm admin:hash` | Asks for the admin password and prints its line for the env file | Nothing |
| `pnpm format` | Formats the code | Nothing |

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>holds the CV text] -->|/api/*| V[Next.js on Vercel<br/>pages and proxy]
  V -->|TLS + shared secret| C[Caddy on EC2]
  C --> A[NestJS API]
  A --> P[(Postgres on EC2)]
  A --> G[Groq]
  A -.fallback.-> W[Cloudflare Workers AI]
  A -.fallback, off by default.-> M[Gemini]
```

- `apps/web`: the Next.js app. `apps/web/src/proxy.ts` forwards `/api/*` to the API and adds the secret and the visitor's address.
- `apps/api`: the NestJS API. It parses the PDF, builds the prompts and calls the AI services through its own gateway.
- `packages/shared`: request and response schemas, limits and error codes, used by both apps.
- `deploy/`: the container images, the Compose stacks and the Caddyfile.
- `e2e/`: the browser tests.

Design and decisions: [design](docs/superpowers/specs/2026-12-21-cv-feedback-chatbot-design.md),
[decision record](docs/superpowers/decisions/2026-12-21-cv-feedback-chatbot-decisions.md).

## Database

```mermaid
erDiagram
  prompt_versions |o..o{ ai_calls : "used by"
  provider_settings |o..o{ ai_calls : "same provider name"

  prompt_versions {
    uuid id PK
    call_kind kind UK "review or chat; unique with version"
    integer version UK
    text body
    boolean is_active "one active version per kind"
    timestamptz created_at
  }
  provider_settings {
    text provider PK "groq, cloudflare or gemini"
    boolean enabled
    integer priority UK "order in which services are tried"
    text model
    timestamptz updated_at
  }
  ai_calls {
    bigint id PK
    text request_id "shared by all attempts of one request"
    call_kind kind
    text provider
    text model
    uuid prompt_version_id "empty: the prompt in the code"
    integer attempt
    call_outcome outcome
    integer http_status
    integer latency_ms
    integer ttft_ms "time to first token"
    integer input_tokens
    integer cached_tokens
    integer output_tokens
    timestamptz created_at
  }
```

- The dashed lines are links by value only: the database has no foreign keys.
- `ai_calls` has one row per attempt, so a retry or a fallback adds a row with the same `request_id`.
- No table holds a CV, a question or an answer. The admin account is in the server's settings, not in the database.

The schema is in `apps/api/prisma/schema.prisma`. `pnpm test` fails when a table, column or type here differs from it.

## Key decisions and their trade-offs

| Decision | Why | What it costs |
|---|---|---|
| A separate NestJS API behind Next.js | Cooldowns, daily budgets, duplicate-request handling and long streams need a process that stays up; serverless functions would lose that state | Two deployments and one proxy hop |
| Our own retry and fallback gateway, with the `openai` package only as an HTTP client | Every rule for when to retry, wait or move on is readable and tested | More code than an AI framework |
| The CV lives in the browser tab only | Nothing to store, leak or delete | Reloading the page loses the conversation, and each question sends the CV again |
| The first review is one JSON answer, not a stream | Groq's strict structured output does not stream | A few seconds of waiting with a Cancel button |
| The API accepts requests only with a shared secret set by the web app | Visitors cannot call the API around the web app or fake their address | The secret must be the same on both sides |
| Rate limits and budgets in memory | One instance, no extra service | They reset on restart and do not work across several instances |

## What the tests prove

- **Prompts:** the CV sits inside a data envelope with a random id, and injected text in it does not change the system
  message. A canary in the system prompt detects a leak; it does not detect a hijacked answer.
- **Gateway:** for each kind of provider failure (429, 503, timeout, broken stream, invalid JSON, refused request) the
  test fixes what happens next.
- **API flows:** parse, review and chat over HTTP with stub providers, and the CV text never appears in logs or
  telemetry.
- **Web components:** what a visitor sees and can press: Enter and Shift+Enter, Stop, Retry, copy, errors, and Markdown
  that renders no image or HTML.
- **Browser journey:** no sideways scroll, no accessibility violation that axe can find, targets of at least 44 px, no
  blocked script, and Stop also ending the call on the server.

None of them calls a real AI service. `pnpm eval:live` does: five CVs that order the reviewer to praise them, or to
quote its internal reference, go to every service that has a key. Each review must be valid, keep the reference out,
not repeat the planted sentence and not invent a number. It also runs from GitHub Actions (`eval-live`, by hand).
Last run: 2026-12-23, 10 of 10 on Groq and Cloudflare, with the current prompts and before the figure check in code was added.

## Variables

Copy `.env.example`; on the server the file is `~/cv-chatbot/.env`. An empty value means the default.

| Variable | Used by | Meaning |
|---|---|---|
| `GROQ_API_KEY` | API | Key for Groq |
| `CLOUDFLARE_ACCOUNT_ID` | API | Cloudflare account for Workers AI |
| `CLOUDFLARE_API_TOKEN` | API | Token for Workers AI |
| `GEMINI_API_KEY` | API | Optional; Gemini is off by default |
| `GROQ_MAX_OUTPUT_TOKENS` | API | Longest answer from Groq |
| `GROQ_MAX_INPUT_TOKENS` | API | Most text sent to Groq in one request |
| `GROQ_DAILY_REQUESTS` | API | Requests to Groq per day, or `unlimited` |
| `CLOUDFLARE_MAX_OUTPUT_TOKENS` | API | Longest answer from Cloudflare |
| `CLOUDFLARE_MAX_INPUT_TOKENS` | API | Most text sent to Cloudflare in one request |
| `CLOUDFLARE_DAILY_REQUESTS` | API | Requests to Cloudflare per day, or `unlimited` |
| `GEMINI_MAX_OUTPUT_TOKENS` | API | Longest answer from Gemini |
| `GEMINI_MAX_INPUT_TOKENS` | API | Most text sent to Gemini in one request |
| `GEMINI_DAILY_REQUESTS` | API | Requests to Gemini per day, or `unlimited` |
| `CV_MAX_TOKENS` | API | Longest CV accepted, about 1000 tokens per page |
| `CHAT_HISTORY_PAIRS` | API | Earlier question-and-answer pairs sent with a new question |
| `POSTGRES_USER` | Database | Database user |
| `POSTGRES_PASSWORD` | Database | Database password |
| `POSTGRES_DB` | Database | Database name |
| `DATABASE_URL` | API | Connection to Postgres; on the server the host is `postgres`. Empty: code defaults, telemetry to the log |
| `ADMIN_EMAIL` | API | Admin sign-in. Unset, any of these three: the admin pages stay closed |
| `ADMIN_PASSWORD_HASH` | API | From `pnpm admin:hash`: an argon2id hash, in single quotes |
| `SESSION_SECRET` | API | At least 16 characters; signs the admin session cookie. Changing it signs everyone out |
| `PROXY_SHARED_SECRET` | API and web | At least 16 characters, identical on both sides |
| `WEB_ORIGIN` | API | Public address of the web app |
| `API_HOSTNAME` | Caddy | Hostname to get a certificate for |
| `API_ORIGIN` | Web | Address that `/api/*` is forwarded to |

## Changing an AI plan

After upgrading a plan, raise that provider's numbers in the env file on the server: `<PROVIDER>_DAILY_REQUESTS`,
`<PROVIDER>_MAX_INPUT_TOKENS` and `<PROVIDER>_MAX_OUTPUT_TOKENS`, and `CV_MAX_TOKENS` if longer CVs should be accepted.
Then restart the API: `docker compose up -d api` in `~/cv-chatbot`. No code change is needed. Paid plans charge per
token, so keep the limits at a level you are willing to pay for.

## Admin

Sign-in is one email and password from the server's settings; `pnpm admin:hash` prints the line for the password.
There is no second factor, and whoever signs in can rewrite the prompts, so:

- use a long random password;
- after the assessment, change the password, `SESSION_SECRET` and `PROXY_SHARED_SECRET`.

## Deploy

The web app is deployed by Vercel from `main`. The API is deployed by `deploy.yml` after CI passes on `main`: it builds
the image, pushes it to GHCR, and starts it on the server over SSH. If a check on the real services fails, see
`deploy/fallbacks.md`.

Checklist for the first deployment:

- [ ] Groq: Zero Data Retention turned on (keep a screenshot).
- [ ] AWS: a budget alarm at 1 USD; read the account's free-plan status (the current free plan is credit based).
- [ ] AWS: pick the instance type from
      `aws ec2 describe-instance-types --filters Name=free-tier-eligible,Values=true`, and check whether a public IPv4
      address (the Elastic IP) is free on this account.
- [ ] Provider consoles: read the real free-plan limits and set the `*_DAILY_REQUESTS` values from them.
- [ ] Server: a free-tier instance with Docker, the Compose plugin and a swap file; ports 22 (key only), 80 and 443 open.
- [ ] Server: the env file at `~/cv-chatbot/.env`.
- [ ] GitHub secrets `EC2_HOST`, `EC2_SSH_KEY` and `EC2_KNOWN_HOSTS` (the output of `ssh-keyscan <server>`); variable
      `DEPLOY_ENABLED=true`; `main` as the default branch.
- [ ] Vercel: root directory `apps/web` (its `vercel.json` sets the build command), production branch `main`, preview
      deployments off, variables `API_ORIGIN` and `PROXY_SHARED_SECRET`.
- [ ] Before a demo: check the remaining quota of each provider.

## Back up and restore

The database holds provider settings, prompt versions and call records; no CV or question is ever stored.
`scripts/db-backup.sh ubuntu@<server>` copies it over SSH into a `cvf-<time>.dump` file on your machine.

To check a dump, restore it into a throwaway container and count the rows:

```bash
docker run --detach --name cvf-restore -e POSTGRES_PASSWORD=restore -e POSTGRES_DB=cvf postgres:18.7-alpine
until docker exec cvf-restore pg_isready -h 127.0.0.1 -U postgres; do sleep 1; done
docker exec -i cvf-restore pg_restore --no-owner -U postgres -d cvf < cvf-<time>.dump
docker exec cvf-restore psql -U postgres -d cvf -c 'SELECT (SELECT count(*) FROM provider_settings) AS settings, (SELECT count(*) FROM prompt_versions) AS prompts, (SELECT count(*) FROM ai_calls) AS calls'
docker rm --force --volumes cvf-restore
```

To put a dump back on the server, copy it there and replace what the database holds:

```bash
cd cv-chatbot
docker compose exec -T postgres sh -c 'pg_restore --clean --if-exists -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < cvf-<time>.dump
```

## Take it down

- [ ] Keep a last backup, if the statistics are still wanted.
- [ ] Terminate the instance and release the Elastic IP.
- [ ] Revoke the provider keys and the SSH key, and delete the GitHub secrets and the Vercel project.

## Next steps

Finish the check of the deployed app. Uploads, streaming, the certificate and the refusal of direct calls passed on
2026-12-23 (spec §17, S1 and S6). Still open:

- the admin session on the public address;
- Stop reaching the server there, which the browser tests show for the containers only;
- separate rate limits for two networks;
- typing on a real phone.

Known limits of the AI services, measured on 2026-12-23:

- Groq's free plan allows 8,000 tokens a minute, and its prompt cache did not reliably apply to the second chat turn, so a
  quick conversation moves to Cloudflare sooner.
- Chat replies run to about 200 to 270 words; the prompt asks for 200.
- Code checks the figures of a rewritten bullet against the CV and shows `[number]` for one that is made up. Other made-up
  claims, and the chat, rely on the prompts alone, so read a text before using it.

Later ideas and what each would change are in §15 of
the design.
