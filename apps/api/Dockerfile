# syntax=docker/dockerfile:1
FROM node:22-alpine AS base

# Enable pnpm via corepack（版本与 CI 的 PNPM_VERSION 保持一致，改版本需两处同步）
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app

# --- dependencies ---
FROM base AS deps

COPY . .
RUN pnpm install --frozen-lockfile

# --- build ---
FROM deps AS build

RUN pnpm --filter @rental-hub/api build

# --- production runner ---
FROM node:22-alpine AS runner

# 构建期注入的版本信息，固化进镜像后由 /api/health 回显，
# 用于核对线上实际运行的版本与提交（部署流水线传入）
ARG APP_VERSION=unknown
ARG GIT_SHA=unknown
ENV APP_VERSION=$APP_VERSION
ENV GIT_SHA=$GIT_SHA

WORKDIR /app
ENV NODE_ENV=production

# Copy root and workspace node_modules required at runtime
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/api-client/node_modules ./packages/api-client/node_modules

# Copy compiled output and package manifests
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/scripts/docker-entrypoint.sh ./apps/api/scripts/docker-entrypoint.sh
COPY --from=build /app/packages/api-client ./packages/api-client
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/pnpm-workspace.yaml ./pnpm-workspace.yaml

WORKDIR /app/apps/api

EXPOSE 3006

ENTRYPOINT ["./scripts/docker-entrypoint.sh"]
