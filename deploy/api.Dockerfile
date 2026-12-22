# The API image. Build from the repository root: docker build -f deploy/api.Dockerfile .
FROM node:24-slim AS build
# Prisma picks its schema engine by the OpenSSL it finds while installing.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter "@cvf/api..."
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter "@cvf/api..." build
# The built API with its production dependencies, and nothing else.
RUN pnpm --filter @cvf/api --prod deploy --legacy /prod

FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /prod ./
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]

# Applies the migrations and seeds the database, then exits. It sits on the API image, so the server downloads
# little more than the migrations themselves.
FROM runtime AS migrate
USER root
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
USER node
COPY --from=build /repo/apps/api/prisma ./prisma
COPY --from=build /repo/apps/api/prisma.config.ts ./
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/db/seed.js"]

# The last stage is what a build without --target makes: the API.
FROM runtime
