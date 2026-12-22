-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "call_kind" AS ENUM ('review', 'chat');

-- CreateEnum
CREATE TYPE "call_outcome" AS ENUM ('ok', 'rate_limited', 'quota_exhausted', 'server_error', 'timeout', 'auth_error', 'invalid_output', 'injection_suspected', 'aborted', 'interrupted');

-- CreateTable
CREATE TABLE "ai_calls" (
    "id" BIGSERIAL NOT NULL,
    "request_id" TEXT NOT NULL,
    "kind" "call_kind" NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_version_id" UUID,
    "attempt" INTEGER NOT NULL,
    "outcome" "call_outcome" NOT NULL,
    "http_status" INTEGER,
    "latency_ms" INTEGER NOT NULL,
    "ttft_ms" INTEGER,
    "input_tokens" INTEGER,
    "cached_tokens" INTEGER,
    "output_tokens" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_settings" (
    "provider" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "priority" INTEGER NOT NULL,
    "model" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_settings_pkey" PRIMARY KEY ("provider")
);

-- CreateTable
CREATE TABLE "prompt_versions" (
    "id" UUID NOT NULL,
    "kind" "call_kind" NOT NULL,
    "version" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prompt_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_calls_created_at_idx" ON "ai_calls"("created_at");

-- CreateIndex
CREATE INDEX "ai_calls_provider_created_at_idx" ON "ai_calls"("provider", "created_at");

-- CreateIndex
CREATE INDEX "ai_calls_request_id_idx" ON "ai_calls"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "prompt_versions_kind_version_key" ON "prompt_versions"("kind", "version");


-- Added by hand: Prisma's schema cannot express these two. `pnpm test:db` checks they survive later migrations.

-- At most one active version per kind of prompt.
CREATE UNIQUE INDEX "prompt_versions_one_active" ON "prompt_versions"("kind") WHERE "is_active";

-- Unique priorities, checked at commit, so that one transaction can swap two providers.
ALTER TABLE "provider_settings"
  ADD CONSTRAINT "provider_settings_priority_key" UNIQUE ("priority") DEFERRABLE INITIALLY DEFERRED;
