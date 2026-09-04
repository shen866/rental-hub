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
├── docker-compose.yml      # 生产部署（Coolify 在服务器上从此文件构建运行）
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

| 流水线                 | 触发                      | 内容                                                          |
| ---------------------- | ------------------------- | ------------------------------------------------------------- |
| `ci.yml`（质量门禁）   | push / PR main            | 静态检查、OpenAPI 契约、API/Web 单测、e2e、迁移守卫、依赖审计 |
| `cd.yml`（部署触发）   | CI 在 main 通过后自动触发 | 调用 Coolify Deploy Webhook，由 Coolify 拉取源码构建并部署    |
| `security.yml`（安全） | push / PR main / 每周定时 | CodeQL 静态分析、gitleaks 密钥扫描、pnpm audit、Dependabot    |

本地提交门禁：husky + lint-staged 会在 `git commit` 前对暂存文件执行 ESLint 修复与 Prettier 格式化。

常用工程命令：

| 命令                 | 说明                                      |
| -------------------- | ----------------------------------------- |
| `pnpm lint:ci`       | 全仓库 ESLint 检查（不带 --fix，CI 同款） |
| `pnpm typecheck`     | 全仓库 TypeScript 类型检查                |
| `pnpm format:check`  | Prettier 格式检查                         |
| `pnpm codegen:check` | 校验 OpenAPI 契约与生成产物是否最新       |

## 生产部署（Coolify）

生产环境由服务器上的 **Coolify** 管理：从仓库 main 源码构建 `docker-compose.yml` 中的
PostgreSQL + API + Web 三个服务，Traefik 负责域名路由与自动 HTTPS，定时任务负责每日数据库备份。

- 安装 Coolify、创建应用、配置环境变量与域名：见 `docs/Coolify部署指南.md`
- GitHub 侧仅需一个 Secret：`COOLIFY_DEPLOY_WEBHOOK_URL`（CI 通过后由 `cd.yml` 触发部署）

### 手工部署（本地验证用）

```bash
cp .env.example .env
# 必须修改：JWT_SECRET=$(openssl rand -hex 32)；公网部署建议配置 SETUP_TOKEN
pnpm prod:up
# 或：docker compose up -d --build
```

- Web 入口：`http://localhost`（API 经 Nginx 反代在 `/api`，Swagger UI 在 `/api/api-docs`）
- API 容器启动时自动执行迁移（`RUN_MIGRATIONS=true`，默认），失败即退出、容器保持 unhealthy

| 命令             | 说明               |
| ---------------- | ------------------ |
| `pnpm prod:up`   | 构建并启动生产容器 |
| `pnpm prod:down` | 停止并移除生产容器 |
| `pnpm prod:logs` | 查看生产容器日志   |

> 首次部署启动后访问 Web 会自动进入初始化向导，创建组织与首个管理员（owner）账号。
> 初始化仅可执行一次；若实例暴露在公网，建议配置 `SETUP_TOKEN` 防止他人抢注。
