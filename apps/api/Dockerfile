# syntax=docker/dockerfile:1
FROM node:22-alpine AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV HUSKY=0

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app

# 依赖层：只复制 manifest 与 lockfile，锁文件不变时可命中缓存
FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/api-client/package.json ./packages/api-client/package.json

# 服务器仍使用 legacy builder（未安装 buildx），不支持 --mount=type=cache
RUN pnpm install --frozen-lockfile

# 开发热更新阶段：docker-compose.dev.yml 的 api 服务使用（target: dev）
FROM deps AS dev

COPY . .
EXPOSE 3006
CMD ["pnpm", "--filter", "@rental-hub/api", "dev"]

# 构建阶段：编译后端，并用 pnpm deploy 生成只含生产依赖的独立目录
FROM deps AS build

COPY . .
RUN pnpm --filter @rental-hub/api build
RUN pnpm --filter @rental-hub/api --prod --legacy deploy /out

# 运行阶段：非 root、只包含 dist + 生产依赖
#
# PID 1 的信号转发与僵尸回收交给 Docker 自带的 init（compose 的 init: true，
# 独立运行时用 docker run --init）。构建期因此不再 apk add tini：
# 服务器访问 dl-cdn.alpinelinux.org 会 TLS 失败并挂起十几分钟，直接导致构建失败。
FROM node:22-alpine AS runner

ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /out/package.json ./package.json
COPY --from=build /out/node_modules ./node_modules
# dist 与入口脚本直接取自构建阶段，不依赖 deploy 输出包含哪些文件
COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/api/scripts ./scripts

RUN chmod +x ./scripts/docker-entrypoint.sh

USER node

EXPOSE 3006

ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
