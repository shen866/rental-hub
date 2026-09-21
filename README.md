# rental-hub

公寓租赁管理全栈（pnpm workspace）。

- `apps/api`：NestJS 11 + TypeORM + PostgreSQL 16 后端
- `apps/web`：React 19 + Vite 8 前端（SPA）
- `packages/api-client`：由后端 OpenAPI 生成的 API 客户端与类型（orval + @tanstack/react-query）

## 目录结构

```
rental-hub/
├── apps/
│   ├── api/                # 后端（NestJS）
│   │   ├── src/            # modules / common / config / shared / generate-openapi.ts
│   │   ├── test/           # e2e 测试（真实 PostgreSQL）
│   │   ├── scripts/        # docker-entrypoint.sh / seed-demo.mjs
│   │   └── openapi.json    # 由脚本导出，供前端 codegen 使用
│   └── web/                # 前端（React + Vite）
│       ├── nginx.conf      # 生产 Nginx 配置
│       └── src/
├── packages/
│   └── api-client/         # OpenAPI 生成的客户端 + 类型（src/generated 为产物）
├── docker-compose.yml      # 测试 / 生产部署（全 Docker 构建，服务器上 docker compose 从此文件构建运行）
├── docker-compose.dev.yml  # 开发环境（postgres + api 热更新 + web HMR，亦可仅启动数据库）
├── .github/workflows/      # CI / 安全扫描流水线
└── .env.example            # 环境变量模板
```

## 快速开始（开发模式）

准备工作（一次性）：

```bash
pnpm install
cp .env.example .env.local  # 按需修改，默认已适配 Docker 开发库
```

开发模式二选一：**方式 A 全 Docker 热更新**（推荐，环境零依赖）或 **方式 B 本地 pnpm 启动**（仅数据库用 Docker）。

### 方式 A：全 Docker 热更新（pnpm dev）

首次需准备开发专用环境变量 `.env.dev`（独立于生产 `.env`，已 gitignore）：

```bash
cp .env.example .env.dev   # 按需修改；公网开发机建议配置 CORS_ORIGINS 与 SETUP_TOKEN
pnpm dev                   # 构建并启动 postgres + api + web，改代码即热更新
```

- 后端：`http://localhost:3006/api`（Swagger UI 在 `/api/api-docs`），`nest --watch` 热重启
- 前端：`http://localhost:5178`，Vite HMR 热更新；`/api` 经 Vite 代理转发到 api 容器
- api 容器每次启动会先执行数据库迁移（幂等），首次启动即完成建库

| 命令               | 说明                                                         |
| ------------------ | ------------------------------------------------------------ |
| `pnpm dev`         | 构建镜像并启动整套开发栈（含依赖变更后的重建，内含 --build） |
| `pnpm dev:logs`    | 跟随 api / web / postgres 日志                               |
| `pnpm dev:migrate` | 在 api 容器内手动执行数据库迁移                              |
| `pnpm dev:restart` | 重启 api / web 容器                                          |
| `pnpm dev:down`    | 停止并移除开发容器（数据卷保留）                             |

热更新边界：

- 挂载的源码改动即时生效（api：`apps/api/src`；web：`apps/web/src` 等）
- 依赖变更（`package.json` / `pnpm-lock.yaml`）后重新执行 `pnpm dev`
- 后端接口契约变更后：先在宿主机执行 `pnpm codegen` 更新 `openapi.json`（或运行 `pnpm --filter @rental-hub/api generate:openapi`），再 `pnpm dev:restart`（web 容器启动时会按 openapi.json 重新生成 api-client）

### 方式 B：本地 pnpm 启动（pnpm db:dev + dev:api / dev:web）

仅数据库用 Docker，前后端在宿主机运行：

```bash
pnpm db:dev                 # 启动 Docker 开发数据库
pnpm migration:run          # 首次 / schema 更新后执行迁移
pnpm dev:api                # 启动后端服务
pnpm dev:web                # 启动前端服务
```

- 后端：`http://localhost:3006/api`，Swagger UI 在 `http://localhost:3006/api/api-docs`
- 前端：`http://localhost:5178`，开发期通过 Vite 代理把 `/api` 转发到 3006

> **环境变量**：`.env.local` 放在根目录

| 命令                 | 说明                          |
| -------------------- | ----------------------------- |
| `pnpm db:dev`        | 启动 Docker 开发数据库        |
| `pnpm db:dev:down`   | 停止 Docker 开发数据库        |
| `pnpm db:dev:logs`   | 查看开发数据库日志            |
| `pnpm migration:run` | 在宿主机执行后端 TypeORM 迁移 |

> 两种方式的数据库是同一个容器 / 数据卷（项目名 `rental-hub-dev`），可随时混用切换。

## CI/CD

| 流水线                 | 触发                      | 内容                                                          |
| ---------------------- | ------------------------- | ------------------------------------------------------------- |
| `ci.yml`（质量门禁）   | push / PR main            | 静态检查、OpenAPI 契约、API/Web 单测、e2e、迁移守卫、依赖审计 |
| `security.yml`（安全） | push / PR main / 每周定时 | CodeQL 静态分析、gitleaks 密钥扫描、pnpm audit、Dependabot    |

本地提交门禁：husky + lint-staged 会在 `git commit` 前对暂存文件执行 ESLint 修复与 Prettier 格式化。

常用工程命令：

| 命令                 | 说明                                      |
| -------------------- | ----------------------------------------- |
| `pnpm lint:ci`       | 全仓库 ESLint 检查（不带 --fix，CI 同款） |
| `pnpm typecheck`     | 全仓库 TypeScript 类型检查                |
| `pnpm format:check`  | Prettier 格式检查                         |
| `pnpm codegen:check` | 校验 OpenAPI 契约与生成产物是否最新       |

## 测试 / 生产部署（全 Docker）

测试与生产均为**全 Docker 构建部署**：从仓库 main 源码构建 PostgreSQL + API + Web 三个服务，
复用同一份 `docker-compose.yml`，仅以独立项目名 + 独立 env 文件隔离；80/443 由宿主机反向代理（如 Nginx）转发到 `WEB_HTTP_PORT`。

### 生产部署

```bash
git clone <仓库地址> && cd rental-hub
cp .env.example .env
# 必须修改：JWT_SECRET=$(openssl rand -hex 32)；公网部署建议配置 SETUP_TOKEN、CORS_ORIGINS
pnpm prod:up
# 或：docker compose up -d --build
```

### 测试环境（staging）部署

与生产同机或独立机器均可，使用独立项目名 `rental-hub-staging` 与独立配置 `.env.staging`：

```bash
cp .env.example .env.staging
# 至少修改：WEB_HTTP_PORT（如 5179，与生产区分）、JWT_SECRET、DB_PASSWORD；
# 数据卷随项目名独立（rental-hub-staging_postgres_data），与生产数据互不影响
pnpm staging:up
# 或：docker compose --env-file .env.staging -p rental-hub-staging up -d --build
```

### 运维要点

- Web 入口：`http://<host>:<WEB_HTTP_PORT>`（API 经 Nginx 反代在 `/api`，Swagger UI 在 `/api/api-docs`）
- API 容器启动时自动执行迁移（`RUN_MIGRATIONS=true`，默认），失败即退出、容器保持 unhealthy
- 后续更新：`git pull` 后重新执行 `pnpm prod:up` / `pnpm staging:up` 即可（compose 会重建有变更的镜像）

| 命令                | 说明                   |
| ------------------- | ---------------------- |
| `pnpm prod:up`      | 构建并启动生产容器     |
| `pnpm prod:down`    | 停止并移除生产容器     |
| `pnpm prod:logs`    | 查看生产容器日志       |
| `pnpm staging:up`   | 构建并启动测试环境容器 |
| `pnpm staging:down` | 停止并移除测试环境容器 |
| `pnpm staging:logs` | 查看测试环境容器日志   |

> 首次部署启动后访问 Web 会自动进入初始化向导，创建组织与首个管理员（owner）账号。
> 初始化仅可执行一次；若实例暴露在公网，建议配置 `SETUP_TOKEN` 防止他人抢注。
