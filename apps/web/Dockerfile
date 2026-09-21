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

# 开发热更新阶段：docker-compose.dev.yml 的 web 服务使用（target: dev）。
# 依赖已装好；源码由 compose 以 bind mount 挂载覆盖，
# api-client 契约产物在容器启动时按 openapi.json 现场生成（见 compose 的 command）。
FROM deps AS dev

COPY . .
EXPOSE 5178
CMD ["pnpm", "--filter", "@rental-hub/web", "dev"]

FROM deps AS build

COPY . .
RUN pnpm --filter @rental-hub/api-client codegen \
    && pnpm --filter @rental-hub/web build

FROM nginx:alpine AS runner

COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
