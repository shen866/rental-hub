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
│   │   ├── src/            # modules / common / config / shared
│   │   ├── test/           # e2e 测试（真实 PostgreSQL）
│   │   ├── scripts/        # generate-openapi.ts / docker-entrypoint.sh
│   │   └── openapi.json    # 由脚本导出，供前端 codegen 使用
│   └── web/                # 前端（React + Vite）
│       ├── nginx.conf      # 生产 Nginx 配置
│       └── src/
├── packages/
│   └── api-client/         # OpenAPI 生成的客户端 + 类型（src/generated 为产物）
├── deploy/                 # 部署运维脚本（backup / deploy / rollback / healthcheck）
├── docker-compose.yml      # 生产全 Docker 部署
├── docker-compose.dev.yml  # 开发数据库（仅 PostgreSQL）
├── .github/workflows/      # CI / CD / 安全扫描流水线
└── .env.example            # 环境变量模板
```

## 快速开始（开发模式）

开发模式下，**数据库使用 Docker**，前后端在本地运行。

```bash
pnpm install
cp .env.example .env.local  # 按需修改，默认已适配 Docker 开发库
pnpm db:dev                 # 启动 Docker 开发数据库
pnpm migration:run          # 首次 / schema 更新后执行迁移
pnpm dev:api                # 启动后端服务
pnpm dev:web                # 启动前端服务
```

- 后端：`http://localhost:3006/api`，Swagger UI 在 `http://localhost:3006/api/api-docs`
- 前端：`http://localhost:5178`，开发期通过 Vite 代理把 `/api` 转发到 3006

> **环境变量**：`.env.local` 放在根目录

### 开发数据库常用命令

| 命令                 | 说明                             |
| -------------------- | -------------------------------- |
| `pnpm db:dev`        | 启动 Docker 开发数据库           |
| `pnpm db:dev:down`   | 停止并移除 Docker 开发数据库容器 |
| `pnpm db:dev:logs`   | 查看开发数据库日志               |
| `pnpm migration:run` | 执行后端 TypeORM 数据库迁移      |

## CI/CD

流水线基于 GitHub Actions，详细设计见 `docs/CICD体系设计.md`。

| 流水线                 | 触发                      | 内容                                                                    |
| ---------------------- | ------------------------- | ----------------------------------------------------------------------- |
| `ci.yml`（质量门禁）   | PR / push main            | 静态检查、OpenAPI 契约、API/Web 单测、e2e、迁移守卫、镜像构建、依赖审计 |
| `cd.yml`（部署）       | CI 在 main 通过后自动触发 | 拉取 GHCR 镜像 → 备份数据库 → 独立迁移 → 探活 → 失败自动回滚            |
| `security.yml`（安全） | PR / push main / 每周定时 | CodeQL 静态分析、gitleaks 密钥扫描、pnpm audit、Dependabot              |

本地提交门禁：husky + lint-staged 会在 `git commit` 前对暂存文件执行 ESLint 修复与 Prettier 格式化。

常用工程命令：

| 命令                 | 说明                                      |
| -------------------- | ----------------------------------------- |
| `pnpm lint:ci`       | 全仓库 ESLint 检查（不带 --fix，CI 同款） |
| `pnpm typecheck`     | 全仓库 TypeScript 类型检查                |
| `pnpm format:check`  | Prettier 格式检查                         |
| `pnpm codegen:check` | 校验 OpenAPI 契约与生成产物是否最新       |

## 生产部署（全 Docker）

生产环境使用 `docker-compose.yml` 统一部署 **PostgreSQL + API + Web（Nginx）**。

### 方式一：CI/CD 自动部署（推荐）

CI 通过后镜像自动推送 GHCR 并部署。服务器初始化一次性配置见 `deploy/README.md`，
所需 GitHub Secrets：`SSH_PRIVATE_KEY`、`SSH_HOST`、`SSH_USER`、`SSH_PORT`、`DEPLOY_PATH`。

日常运维脚本（在服务器 `DEPLOY_PATH` 下执行）：

| 脚本                             | 说明                                  |
| -------------------------------- | ------------------------------------- |
| `./deploy/deploy.sh <tag> <sha>` | 部署指定镜像版本（CD 流水线自动调用） |
| `./deploy/rollback.sh <tag>`     | 回滚到指定镜像版本                    |
| `./deploy/backup.sh`             | 手动触发数据库备份（发布前自动执行）  |
| `./deploy/healthcheck.sh`        | 探活检查（存活 + 就绪）               |

### 方式二：手工部署

### 1. 准备环境变量

```bash
cp .env.example .env
# 必须修改：
#   JWT_SECRET=$(openssl rand -hex 32)
# 可选修改：
#   DB_PASSWORD、DB_NAME、API_PORT、WEB_PORT、CORS_ORIGINS、SETUP_TOKEN
```

> 首次部署启动后访问 Web 会自动进入初始化向导，创建组织与首个管理员（owner）账号。
> 初始化仅可执行一次；若实例暴露在公网，建议配置 `SETUP_TOKEN` 防止他人抢注。

### 2. 启动服务

```bash
pnpm prod:up
# 或：docker compose up -d --build
```

### 3. 访问

- Web 入口：`http://localhost`（默认 80 端口）
- 后端 API：`http://localhost/api`
- Swagger UI：`http://localhost/api/api-docs`

### 4. 常用命令

| 命令             | 说明               |
| ---------------- | ------------------ |
| `pnpm prod:up`   | 构建并启动生产容器 |
| `pnpm prod:down` | 停止并移除生产容器 |
| `pnpm prod:logs` | 查看生产容器日志   |

> 手工部署时 API 容器启动前会自动执行 `migration:run`（`RUN_MIGRATIONS=true`，默认）。
> CI/CD 部署时由 `deploy.sh` 先以一次性容器显式执行迁移（失败即中止发布），应用容器
> `RUN_MIGRATIONS=false`，避免迁移与启动耦合导致 crash loop。
> Web 容器使用 Nginx 托管 SPA 静态产物，并把 `/api/*` 反向代理到 API 容器。
