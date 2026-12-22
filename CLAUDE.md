# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Always also check the global CLAUDE.md at `~/.claude/CLAUDE.md`: it defines behavioral rules (`~/.claude/rules/*.md`)
that apply across all projects.

integration-branch: dev

## Overview

An AI CV feedback chatbot. The user uploads a PDF CV, gets a structured
AI review, then asks follow-up questions in a streamed chat; an admin manages AI providers and prompts and sees call
stats. Deadline **2026-12-28 23:59 Vietnam time**. The owner must be able to explain every line: where a library would
hide the core logic (retry, fallback, injection defence), write the code ourselves.

**Current phase (as of Dec 2026): the spec and the implementation plan (`docs/superpowers/plans/`) are approved, on
2026-12-22.** The plan's checkboxes show what is done.

## Read first

1. `docs/superpowers/specs/2026-12-21-cv-feedback-chatbot-design.md`: the design (canonical). §1 maps every brief
   requirement to a section; §16 has the P0/P1/P2 tiers and the cut rule; §17 lists smoke tests S1–S6, which run
   after the key-free build, once the owner has filled in the variables of `.env.example`.
2. `docs/superpowers/decisions/2026-12-21-cv-feedback-chatbot-decisions.md`: all decisions with rejected options.
3. `docs/mockups/index.html`: approved UI mockup; the source of truth for look, layout and copy.
4. `docs/handoff/` (local only, gitignored): latest session handoff, if present.

Claims marked **ASSUMPTION** in the spec are unverified until their smoke test passes. Keep every value that depends on
one in `apps/api/src/config/tuning.ts`.

## Planned architecture (from the spec, not yet built)

- pnpm workspace: `apps/web` (Next.js on Vercel), `apps/api` (NestJS ESM in Docker on EC2), `packages/shared`
  (zod schemas, types, limits, error codes), `deploy/` (compose, Caddyfile).
- `packages/shared` is the single copy of every contract. Never redefine a schema, limit or error code in an app.
- The API core flow must work without the DB: provider settings and prompts fall back to code defaults, telemetry
  falls back to the logger.
- CV text never reaches disk, logs or `ai_calls`. Tests must assert this.

Test commands, tiers and what each needs are in spec §12; CI/CD is in §13. Once code exists, replace this section with
verified commands via the `write-claude-md` skill.

## Docs and git conventions

- Committed documents are in **English** under `docs/`. Vietnamese copies live only in `docs-vi/` (gitignored); if
  they conflict, English wins. Handoffs go in `docs/handoff/` (gitignored, English).
- Topic branch → PR → `dev`. Open a PR from `dev` to `main` only when the owner asks; merging it deploys. Never push
  directly to `dev` or `main`. There is no remote yet (as of Dec 2026).
- Commit scope used so far: `design`. Only `.env.example` is committed; every other `.env*` is gitignored.
