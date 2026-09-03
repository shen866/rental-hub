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

# Regenerate api-client from the committed OpenAPI spec, then build the SPA
RUN pnpm --filter @rental-hub/api-client codegen \
    && pnpm --filter @rental-hub/web build

# --- production runner ---
FROM nginx:alpine AS runner

COPY --from=build /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
