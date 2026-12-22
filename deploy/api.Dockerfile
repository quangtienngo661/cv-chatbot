# The API image. Build from the repository root: docker build -f deploy/api.Dockerfile .
FROM node:24-slim AS build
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

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /prod ./
USER node
EXPOSE 3001
CMD ["node", "dist/main.js"]
