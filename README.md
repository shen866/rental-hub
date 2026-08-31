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
├── docker-compose.yml      # 生产全 Docker 部署
├── docker-compose.dev.yml  # 开发数据库（仅 PostgreSQL）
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

| 命令                 | 说明                              |
| -------------------- | --------------------------------- |
| `pnpm db:dev`        | 启动 Docker 开发数据库            |
| `pnpm db:dev:down`   | 停止并移除 Docker 开发数据库容器  |
| `pnpm db:dev:logs`   | 查看开发数据库日志                |
| `pnpm migration:run` | 执行后端 TypeORM 数据库迁移       |

## 生产部署（全 Docker）

生产环境使用 `docker-compose.yml` 统一部署 **PostgreSQL + API + Web（Nginx）**。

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

| 命令              | 说明                          |
| ----------------- | ----------------------------- |
| `pnpm prod:up`    | 构建并启动生产容器            |
| `pnpm prod:down`  | 停止并移除生产容器            |
| `pnpm prod:logs`  | 查看生产容器日志              |

> 生产镜像中，API 容器启动前会自动执行 `migration:run`，无需手动迁移。
> Web 容器使用 Nginx 托管 SPA 静态产物，并把 `/api/*` 反向代理到 API 容器。