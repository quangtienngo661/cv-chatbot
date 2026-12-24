# How AI was used

AI wrote nearly all of the code, tests and documents in this repository. The owner set the direction, chose between the
options and approved each stage.

## Tools

- **Claude Code** with two models: Claude Opus 5.6 for the design, the plan and the reviews, Claude Sonnet 5.6 for most of
  the code and tests.
- **Separate AI reviewers.** A fresh agent that had not written the work reviewed the design, the plan and the finished
  code. It was given the documents and the branch, not the author's conclusions.

## Who did what

| Part | AI | Owner |
|---|---|---|
| Design | Proposed options with trade-offs and wrote the spec | Chose between the options; see the [decision record](docs/superpowers/decisions/2026-12-21-cv-feedback-chatbot-decisions.md) |
| UI | Built the mockup, then the components from it | Approved the mockup |
| Plan | Wrote the task list | Had the fixed AI limits changed (see below), then approved it |
| Code and tests | Wrote them task by task, test first, and merged pull requests once CI passed | Allowed that, and decides at the planned stops |
| Reviews | Found defects, then fixed them with a failing test first | Decides on open points |
| Accounts, keys, deployment | Prepared the files and checklists | Creates the accounts and enters the keys |

## One AI output that was rejected

**What AI produced.** The plan fixed the limits for the AI services in the code: how long an answer may be, how much text is
sent, how many requests a day. The numbers suited the free plans.

**Why it was wrong.** The owner asked what happens after upgrading to a paid plan. The service would allow more, but our own
code would still cut answers short, and every change of plan would need a code change and a deployment.

**What was done.** The owner rejected that part. The limits became environment variables, set per provider, because one
service can be paid while another stays free. A value out of range stops the API at startup and names the variable. An
answer that still reaches the limit gets a Continue button. See decision 39 in the decision record.

## Mistakes found along the way

| What AI got wrong | How it was found | What changed |
|---|---|---|
| The plan never filled the production database with its first settings, so every review would have failed after the first deployment while the health check stayed green | AI review of the plan, before any code | The deployment seeds the database, and empty tables fall back to defaults in the code |
| The 10 s limit for reading a PDF could not stop the work: a dense 1.2 MB file blocked the whole API for 112 s | AI review of the finished core flow | PDFs are read in a worker thread that can be stopped (PR #7) |
| Streamed answers would have appeared all at once, because Next.js compression held them back | A trial run during planning, not reading the code | Stream responses are sent with `no-transform` |
| The admin password could end up in the page address if the form was sent before the page had loaded fully | AI review of the admin pages | Fixed in PR #9 |
| The design switched a service the admin had turned off back on while the database was down | AI review of the database and admin work | The owner chose to keep the settings last read (decision 40, PR #11) |
| A PDF of about 2 kB could freeze the whole API for 24 s: trimming spaces took quadratic time | AI review of the finished build (planning session) | The trim is linear; a test reads such a file through the CV service and measures the stall |
| The web app could not build on Vercel: the shared package was not built first | The same AI review, in a clean clone | `vercel.json` builds it, and CI runs that command from a fresh install |
| The plan left out shadcn/ui, which the owner had chosen, and nobody asked | AI reviewers saw the build differ; the owner insisted the decision be followed | Button and Dialog are now built on shadcn/ui, with the look unchanged |
| The real Groq model wrote figures the CV does not have into rewritten bullets | `eval:live`, then the same case repeated | The owner chose to tighten both prompts (decision 43) |
| After that fix the model still made up details for a thin CV ("30+ students") and lost real figures of a full one | AI read the answers for the owner's CV; the owner asked for more rounds | New prompts, a lower temperature, and a check of the figures in code (decision 44) |
| The question box moved out of view: hidden labels made the page itself scroll | The owner, using the app | Fixed, and the browser tests check that the page does not scroll |
| A wide table in a chat answer was cut off on the right, with no way to scroll to the rest | AI trying the chat with real answers | Cells wrap and the table scrolls by itself; the stub answer now has such a table, so the browser tests cover it |
| An unknown Cloudflare model answers 400, which ended the request instead of moving on | Provider smoke test | Mapped to the next service, test first |

## Work log

| Date | Work | AI | Owner | Checked by |
|---|---|---|---|---|
| 2026-12-21 | Design | Options, spec, decision record | Made the design decisions | AI review of the spec |
| 2026-12-22 | Mockup and plan | Clickable mockup, 31 tasks | Approved both; limits moved to the environment; answers in English only | Browser checks of the mockup, AI review of the plan |
| 2026-12-22 | Core flow: upload, review, chat (PRs #1 to #7) | Code, tests, fixes after review | Allowed merging on green CI | CI, browser tests, AI review |
| 2026-12-22 | Database, injection eval, admin pages, export (PRs #8, #9 and #11) | Code, tests, fixes after review | Allowed merging on green CI | CI, tests on a real Postgres, browser tests, AI review |
| 2026-12-23 | Fixes from a review of the finished build: the PDF freeze, the Vercel build, blank review texts, a slow pattern, small gaps against the spec | Tests first, fixes | Approved the fix plan; kept the drop zone without keyboard focus (decision 41) | CI, tests on a real Postgres, browser tests, an upload of the hostile PDF to the built API |
| 2026-12-23 | shadcn/ui for the button and the dialog, as decision 20 says | Code, dialog tests first, screenshots before and after | Required the decision to be followed | CI, component and browser tests, screenshot and style comparison at 360 and 1280 px |
| 2026-12-23 | First test against real AI services: smoke tests S2 to S5, injection eval, one walk through the app | Smoke script, measurements, fixes | Entered the keys; kept the token estimate and chose the prompt fix (decisions 42 and 43) | `eval:live` 10 of 10 after the fix, measurements in the spec |
| 2026-12-23 | Prompts that stop the model from making things up, a figure check in code, the question box, a database diagram | 18 prompt rounds with real calls, code, tests first | Reported the question box, asked for the prompt rounds and the diagram, approved the figure check (decision 44) | `eval:live` 10 of 10 before the figure check was added, reviews and answers through the running app, unit tests |
| 2026-12-23 | First deployment: Vercel, EC2, a free hostname | Setup script for the variables and secrets, step-by-step guidance, checks of the public address | Created the accounts and the server, entered the keys, approved the release | Requests and a browser against the public address (results in spec §17) |
| 2026-12-24 | Wide tables in the chat, documents brought up to date | Test first, fix, documents | Approved the work | Unit tests, a browser at 360 and 1280 px |

**Not checked yet (2026-12-24):** no real call has needed the repair for a wrong figure yet, only tests did. The model can still make a claim without a figure, or credit one project with the work of
another; only the prompt guards against that. On the public address, the admin session, Stop reaching the server, rate limits for two
networks and a real phone are still to be checked. Gemini has not been called, and Cloudflare's daily-quota error has not
been triggered.
