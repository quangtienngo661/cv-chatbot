# CV Feedback Chatbot: plan summary (2026-12-22)

Full plan: `docs/superpowers/plans/2026-12-22-cv-feedback-chatbot.md`

**1. Foundation**
- 0: Check that the remote has `dev` and Docker runs
- 1: Set up the workspace, the web and API shells, and CI

**2. Contracts, CV parsing, security**
- 2: Define the shared schemas, limits and error codes
- 3: Config, error format, `/health`
- 4: Reject requests that bypass the web app; limit requests per IP
- 5: Read and check the PDF in memory

**3. Prompts and AI gateway**
- 6: Assemble prompts and wrap CV data against injection
- 7: Rules for retry, cooldown, budget and canary leaks
- 8: Connect Groq, Cloudflare and the stub AI
- 9: Write telemetry to the log
- 10: Run reviews and chats across providers, switching on failure

**4. Endpoints**
- 11: Review endpoint that merges duplicate requests
- 12: Streaming chat endpoint

**5. Web**
- 13: Web-to-API connection and session state
- 14: Upload screen and retention notice
- 15: Review cards and chat

**6. Package P0**
- 16: Docker images, E2E smoke test at 360 and 1280 px
- 17: Deploy files, README, `AI_USAGE.md`
- **Stop 1:** independent review of P0

**7. P1**
- 18: Postgres schema and migration
- 19: Telemetry, provider settings and prompts from the database
- 20: Injection eval against real models

**8. P2** (dropped if P1 is not finished by the end of 2026-12-26)
- 21: Admin sign-in
- 22: Provider management and stats API
- 23: Prompt version API
- 24: Admin pages
- 25: Export the review to Markdown and PDF
- 26: Connect Gemini
- 27: Full E2E and backup script
- **Stop 2:** independent review of P1 and P2

**9. Real services**
- 28: **Stop and ask for keys** (no later than the morning of 2026-12-26)
- 29: Provider smoke tests; adjust limits to the results
- 30: Deploy, check the public URL, turn on branch protection

# CV Feedback Chatbot: as-built (2026-12-24)

Live at https://cv-feedback-ma.vercel.app: the web app on Vercel, the API, Postgres and Caddy on one EC2 instance. All tiers of the
plan (P0, P1, P2) are built, in PRs #1 to #15.

**What differs from the plan**
- AI limits are variables per provider, not constants in the code (decision 39).
- While the database is down, the settings and prompts last read stay in use (decision 40).
- The keyboard reaches the "Choose file" button, not the drop zone (decision 41).
- Code checks the figures in rewritten bullets: one repair call, then `[number]` (decision 44). The plan relied on the prompts.
- The button and the dialog were first built without shadcn/ui, against decision 20, and rebuilt on it in PR #13.
- PDFs are read in a worker thread, because a time limit alone could not stop the work (PR #7).

**Results:** smoke tests S1 to S6 are in spec §17, with what is still open on the public address. The last `eval:live` run passed 10 of
10 on 2026-12-23, before the figure check in code was added.

**Known gaps**
- A failed deployment does not roll back by itself.
- Rate limits and budgets are in memory, so a restart resets them.
- Made-up claims without a figure, and the chat, rely on the prompts alone.
