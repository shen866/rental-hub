FROM node:22-bookworm-slim AS deps
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/client/package.json apps/client/
COPY apps/admin/package.json apps/admin/
COPY apps/guide/package.json apps/guide/
COPY packages/api-client/package.json packages/api-client/
COPY packages/ui/package.json packages/ui/
COPY packages/frontend/package.json packages/frontend/
RUN corepack enable && pnpm install --frozen-lockfile

FROM deps AS dev
COPY . .

FROM dev AS api-build
RUN pnpm --filter @rental-hub/api build && pnpm --filter @rental-hub/api --prod --config.inject-workspace-packages=true --offline deploy /out

FROM node:22-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=api-build /out/node_modules ./node_modules
COPY --from=api-build /app/apps/api/dist ./dist
COPY --from=api-build /app/apps/api/recognition/core ./recognition/core
COPY --from=api-build --chown=root:node /app/apps/api/recognition/train ./recognition/train
COPY --from=api-build /app/apps/api/recognition/worker.ts /app/apps/api/recognition/runtime.sha256 /app/apps/api/recognition/package.json ./recognition/
COPY --from=api-build /app/apps/api/scripts/docker-entrypoint.sh ./entrypoint.sh
USER node
EXPOSE 3006
ENTRYPOINT ["/app/entrypoint.sh"]

FROM dev AS web-build
ARG VITE_BASE_PATH=/
RUN pnpm --filter @rental-hub/api-client codegen && pnpm --filter @rental-hub/client build && pnpm --filter @rental-hub/admin build

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
COPY --from=web-build /app/apps/client/dist /usr/share/nginx/html
COPY --from=web-build /app/apps/admin/dist /usr/share/nginx/html/admin
COPY apps/client/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
