# syntax=docker/dockerfile:1
FROM node:22-alpine AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json

ENV HUSKY=0
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# 开发热更新阶段：docker-compose.dev.yml 的 api 服务使用（target: dev）。
# 依赖已装好；源码由 compose 以 bind mount 挂载覆盖，改代码即触发热重启。
FROM deps AS dev

COPY . .
EXPOSE 3006
CMD ["pnpm", "--filter", "@rental-hub/api", "dev"]

FROM deps AS build

COPY . .
RUN pnpm --filter @rental-hub/api build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/api-client/node_modules ./packages/api-client/node_modules

COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/scripts/docker-entrypoint.sh ./apps/api/scripts/docker-entrypoint.sh
COPY --from=build /app/packages/api-client ./packages/api-client
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/pnpm-workspace.yaml ./pnpm-workspace.yaml

RUN chmod +x ./apps/api/scripts/docker-entrypoint.sh

WORKDIR /app/apps/api

EXPOSE 3006

ENTRYPOINT ["./scripts/docker-entrypoint.sh"]
