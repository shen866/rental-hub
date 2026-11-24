FROM node:22-alpine AS deps
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
COPY packages/api-client/package.json packages/api-client/
COPY packages/investment-model/package.json packages/investment-model/
RUN corepack enable && pnpm install --frozen-lockfile

FROM deps AS dev
COPY . .

FROM dev AS api-build
RUN pnpm --filter @rental-hub/api build && pnpm --filter @rental-hub/api --prod --legacy deploy /out

FROM node:22-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=api-build /out/node_modules ./node_modules
COPY --from=api-build /app/apps/api/dist ./dist
COPY --from=api-build /app/apps/api/scripts/docker-entrypoint.sh ./entrypoint.sh
USER node
EXPOSE 3006
ENTRYPOINT ["/app/entrypoint.sh"]

FROM dev AS web-build
ARG VITE_BASE_PATH=/
RUN pnpm --filter @rental-hub/api-client codegen && pnpm --filter @rental-hub/web build && pnpm --filter @rental-hub/mobile build

FROM nginxinc/nginx-unprivileged:stable-alpine AS web
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
COPY --from=web-build /app/apps/mobile/dist /usr/share/nginx/html/mobile
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
