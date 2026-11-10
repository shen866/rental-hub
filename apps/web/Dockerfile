# syntax=docker/dockerfile:1
FROM node:22-alpine AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV HUSKY=0

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app

# 依赖层：只复制 manifest 与 lockfile
FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/mobile/package.json ./apps/mobile/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json

# 服务器仍使用 legacy builder（未安装 buildx），不支持 --mount=type=cache
RUN pnpm install --frozen-lockfile

# 开发热更新阶段：docker-compose.dev.yml 的 web 服务使用（target: dev）
FROM deps AS dev

COPY . .
EXPOSE 5178
CMD ["pnpm", "--filter", "@rental-hub/web", "dev"]

# 构建阶段：按已提交的 openapi.json 生成客户端，再构建静态站点
FROM deps AS build

# 部署基路径：子路径部署（如 /rental-hub/）时通过 --build-arg 传入；默认根路径
ARG VITE_BASE_PATH=/
ENV VITE_BASE_PATH=$VITE_BASE_PATH

COPY . .
RUN pnpm --filter @rental-hub/api-client codegen \
    && pnpm --filter @rental-hub/web build \
    && pnpm --filter @rental-hub/mobile build

# 运行阶段：非特权 Nginx（监听 8080，无需 root）
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner

COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY --from=build /app/apps/mobile/dist /usr/share/nginx/html/mobile
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 8080
