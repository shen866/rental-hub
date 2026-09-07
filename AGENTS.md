# Agent Instructions

> 当修改具体目录下的文件时，应同时阅读该目录及父目录中的 `AGENTS.md`，越深层的规则越具体（目前 `apps/web/AGENTS.md` 有前端专项规范）。

## 项目简介

本项目是公寓租赁管理系统的全栈 monorepo，采用 pnpm workspace（Node 22 + pnpm 10）：

- `apps/api`：NestJS 11 + TypeORM + PostgreSQL 16 后端（`@rental-hub/api`）
- `apps/web`：React 19 + Vite 8 前端 SPA（`@rental-hub/web`，UI 组件库为 antd 6）
- `packages/api-client`：由后端 OpenAPI 生成的 API 客户端与类型（orval + @tanstack/react-query，`@rental-hub/api-client`）

业务领域：公寓/房间、租客、租约、账单、抄表、收款、退房结算、业主（房东）、拿房合同（master-lease）、台账、导入、初始化向导等。

## 目录结构

```
rental-hub/
├── apps/
│   ├── api/                    # 后端（NestJS）
│   │   ├── src/
│   │   │   ├── modules/        # 业务模块：apartments / auth / bills / checkouts / events /
│   │   │   │                   # expenses / identity / imports / landlords / leases /
│   │   │   │                   # ledger / master-leases / scheduling / setup / tenants
│   │   │   ├── common/         # decorators / dto / filters / guards / interceptors / utils
│   │   │   ├── config/         # app.config / database.config / env.validation（zod 校验）
│   │   │   ├── shared/database # TypeORM DatabaseModule、decimal transformer
│   │   │   ├── database/       # data-source.ts + migrations（TypeORM 迁移，共 6 个）
│   │   │   └── health/         # 健康检查
│   │   ├── test/               # e2e 测试（*.e2e-spec.ts，连真实 PostgreSQL）
│   │   ├── scripts/            # docker-entrypoint.sh 等
│   │   └── openapi.json        # 由 generate:openapi 脚本导出，是前端 codegen 的输入
│   └── web/                    # 前端（React + Vite）
│       ├── src/
│       │   ├── pages/          # 业务页面（dashboard / apartments / leases / bills / ...）
│       │   ├── components/     # 通用组件（PageHeader / StatCard / PaymentModal / ...）
│       │   ├── auth/           # AuthContext（JWT 存 localStorage）、SetupGate
│       │   ├── layouts/        # AdminLayout
│       │   ├── lib/            # http（错误消息提取）、format、bill 等工具
│       │   └── test/           # 测试工具（factories、utils）
│       └── nginx.conf          # 生产 Nginx 配置（反代 /api 到后端）
├── packages/
│   └── api-client/
│       ├── src/generated/      # orval 产物（不入库，ESLint 忽略）
│       └── src/custom-instance.ts  # 自定义 fetch mutator：注入 Bearer Token、解包 { data }
├── docker-compose.yml          # 生产部署（Coolify 从源码构建：postgres + api + web）
├── docker-compose.dev.yml      # 开发数据库（仅 PostgreSQL）
├── .github/workflows/          # ci.yml / cd.yml / security.yml
├── .env.example                # 环境变量模板（根目录 .env.local 为本地开发配置）
└── tsconfig.base.json
```

## 快速开始（开发模式）

开发模式下数据库用 Docker，前后端本地运行：

```bash
pnpm install
cp .env.example .env.local   # 默认已适配 Docker 开发库
pnpm db:dev                  # 启动 Docker 开发数据库
pnpm migration:run           # 首次 / schema 更新后执行迁移
pnpm dev:api                 # 后端：http://localhost:3006/api，Swagger UI 在 /api/api-docs
pnpm dev:web                 # 前端：http://localhost:5178，Vite 把 /api 代理到 3006
```

环境变量统一放在 monorepo **根目录**（`.env.local` / `.env`），API（NestJS ConfigModule）与 Web（Vite `envDir`）共享同一份。

## 构建与测试命令

### 根目录（常用）

| 命令                 | 说明                                           |
| -------------------- | ---------------------------------------------- |
| `pnpm build`         | 全部包构建                                     |
| `pnpm test`          | 全部包单测                                     |
| `pnpm lint:ci`       | 全仓库 ESLint（不带 --fix，CI 同款）           |
| `pnpm typecheck`     | 全仓库 TypeScript 类型检查                     |
| `pnpm format:check`  | Prettier 格式检查                              |
| `pnpm codegen`       | 后端导出 openapi.json → orval 生成前端客户端   |
| `pnpm codegen:check` | 校验 OpenAPI 契约与生成产物是否最新（CI 门禁） |
| `pnpm migration:run` | 执行 TypeORM 数据库迁移                        |
| `pnpm db:dev` 等     | 开发数据库的启动/停止/日志                     |
| `pnpm prod:up` 等    | 本地 docker compose 验证生产构建               |

### 后端（`apps/api`）

- 单测：`pnpm --filter @rental-hub/api test`（Jest，`src/**/*.spec.ts`）
- e2e：`pnpm --filter @rental-hub/api test:e2e`（Jest + supertest，**连真实 PostgreSQL**，使用 `TEST_DATABASE_URL`，必须与 `DATABASE_URL` 不同库；`maxWorkers: 1`，超时 60s）
- 迁移：`migration:generate` / `migration:run` / `migration:revert` / `migration:show`（基于 `src/database/data-source.ts`）
- `DB_SYNCHRONIZE` 生产必须保持 false，schema 变更走迁移文件

### 前端（`apps/web`）

- 单测：`pnpm --filter @rental-hub/web test`（Vitest 4 + jsdom + @testing-library，`src/**/*.test.ts(x)`）
- 构建：`tsc --noEmit` + `vite build`（构建内含类型检查）

## API 契约工作流（重要）

前端不手写请求代码，链路为：**后端 NestJS 装饰器 → openapi.json → orval → React Query hooks**。

1. 修改后端接口后运行 `pnpm codegen`（会重建后端、导出 `apps/api/openapi.json`、用 orval 按 tags 拆分生成到 `packages/api-client/src/generated/`）。
2. `src/generated` 是产物、不入库；手写层是 `custom-instance.ts`（注入 `Authorization: Bearer`，解包统一响应 `{ data: ... }`，401 时清除 token 并跳转 `/login`，错误抛 `ApiError`）。
3. CI 的 `codegen:check` 会验证契约与产物一致，改接口忘跑 codegen 会导致 CI 失败。

## 运行时架构要点（后端）

- 全局前缀 `api/v1`（ADR-003）：业务端点为 `/api/v1/staff/<域>/...`（运营端 controller 自带 `staff/` 前缀）；`/api/health`、`/api/health/ready`、Swagger（`/api/api-docs`）属基础设施，不带版本号（`app.setup.ts`）。
- 成功响应由 `TransformInterceptor` 统一包装为 `{ data: ... }`；错误由 `HttpExceptionFilter` 统一为 `{ statusCode, message }`。
- 全局守卫：`SystemReadyGuard`（未初始化时拦截）、`ThrottlerGuard`（60s/120 次）；鉴权用 `JwtAuthGuard` + `PermissionsGuard`，装饰器：`@Public()`、`@RequirePermissions(...)`、`@CurrentUser()`。
- 全局 `ValidationPipe({ whitelist: true, transform: true })`；启动时用 zod 校验环境变量（`config/env.validation.ts`）。
- 安全中间件：helmet；CORS 由 `CORS_ORIGINS` 控制；密码用 bcryptjs 散列。
- `@nestjs/schedule` 定时任务：`scheduling` 模块的账单生成（billing-schedule）。
- 生产容器启动时自动执行迁移（`RUN_MIGRATIONS=true`，entrypoint 默认），迁移失败进程退出、容器 unhealthy。

## 前端架构要点

- 路由 react-router-dom 7，布局 `AdminLayout`，登录态在 `AuthContext`（token + 当前用户存 localStorage）。
- 数据请求一律使用 `@rental-hub/api-client` 生成的 React Query hooks；mutation 错误提示用 `lib/http.ts` 的 `useErrorMessage()` / `getErrorMessage()`。
- 全局错误提示：QueryClient 在 React 树外，antd message 实例由 `GlobalMessageBridge` 注入（`lib/http.ts` 的 `setMessageInstance` / `notifyError`）。
- 样式规范见 Prettier 配置：`singleQuote: true`、`trailingComma: 'all'`。
- **修改 `apps/web` 代码前必读 `apps/web/AGENTS.md`**：优先使用 antd 6 组件；`message.error/success/...` 返回 PromiseLike，禁止在 React Query mutation 回调中作为箭头函数隐式返回（会导致 `isPending` 持续到提示关闭），必须用大括号包起来或显式 `void`。

## CI/CD 与部署

流水线基于 GitHub Actions（Node 22、pnpm 10.33.0，与 Dockerfile 的 corepack 版本保持一致）：

| 流水线         | 触发                      | 内容                                                                                                              |
| -------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `ci.yml`       | push / PR main            | 静态检查（lint/format/typecheck）、OpenAPI 契约、API/Web 单测、e2e（自带 PostgreSQL service）、迁移守卫、依赖审计 |
| `cd.yml`       | CI 在 main 通过后自动触发 | 调用 Coolify Deploy Webhook（Secret：`COOLIFY_DEPLOY_WEBHOOK_URL`）                                               |
| `security.yml` | push / PR main / 每周     | CodeQL、gitleaks 密钥扫描、pnpm audit、Dependabot                                                                 |

本地提交门禁：husky + lint-staged，`git commit` 前对暂存文件执行 `eslint --fix` 与 `prettier --write`。

生产部署由服务器上的 **Coolify** 管理：从 main 源码构建 `docker-compose.yml` 三个服务（postgres / api / web），Traefik 负责域名与 HTTPS，定时任务每日 pg_dump 备份到 `BACKUP_DIR`。详见 `docs/Coolify部署指南.md`、`docs/CICD体系设计.md`。首次部署后访问 Web 进入一次性初始化向导（创建组织与 owner 账号），公网部署应配置 `SETUP_TOKEN`。

## 环境变量

模板见 `.env.example`，关键项：

- `API_PORT`（默认 3006）、`JWT_SECRET`（部署必须换成强随机串）、`JWT_EXPIRES_IN`、`BCRYPT_SALT_ROUNDS`、`CORS_ORIGINS`（生产必填）、`SETUP_TOKEN`（可选，防初始化抢注）
- `DATABASE_URL`（开发指向 Docker 开发库）、`TEST_DATABASE_URL`（e2e 专用，必须是独立库）、`DB_SYNCHRONIZE`（生产必须 false）
- Docker 部署：`DB_USER` / `DB_PASSWORD` / `DB_NAME` / `BACKUP_DIR` / `DB_PORT`
- 前端：`VITE_API_TARGET`（开发期 Vite 代理目标）

## 安全注意事项

- 密钥、`.env.local`、`.env` 不得入库；仓库配置 gitleaks 扫描。
- 后端默认开启 helmet、全局限流、CORS 白名单；生产数据库不映射宿主机端口。
- 任何涉及鉴权/权限的改动需同步检查 `JwtAuthGuard`、`PermissionsGuard` 与 e2e 测试。

## 代码规范

- 单一职责：一个组件只做一件事，一个函数只做一件事；事情太多就拆分。
- 代码语义化：禁止魔法数字，命名语义化。
- 优先组合而非重复：复用项目组件、工具函数和通用 Hooks，不要复制粘贴相似代码。
- 优先类型推断：尽可能依赖 TypeScript 类型推断；除非为了导出、清晰表达或类型收窄，避免显式类型注解或接口。
- ESLint：`typescript-eslint` 的 recommendedTypeChecked；未使用变量以下划线 `_` 开头豁免；`no-explicit-any` 关闭但测试文件外请保持类型安全。
- **架构边界（`boundaries/dependencies`，error 级）**：`apps/api/src/modules/*` 下的每个目录是一个域，域模块之间禁止直接 import 对方的内部「行为层」实现。分层约定：实体属共享数据层——TypeORM 关系图是全局的，实体文件归域所有（表结构归口），跨域 import `entities/**` 合法；行为层跨域只允许经四条通道 ①`events` 域的领域事件（跨域写联动）②对方的 `*.module.ts` 模块类（仅限其 exports）③对方的 `index.ts` 门面 barrel（仅导出服务/类型/纯函数，严禁导出模块类，避免 ESM 循环加载）④`identity/permissions.constants.ts` 共享权限常量。跨域读数据走对方的 Data 模块（如 `lease-data.module.ts`、`master-lease-data.module.ts`）。规则已是 error 级，新增跨域依赖必须走上述通道。
- 提交前 lint-staged 会自动修复与格式化，`pnpm lint:ci` 是 CI 同款检查（告警即失败）。

## 函数设计规则

- **一个函数，一个动作。** 函数应该要么获取数据、要么转换数据、要么渲染、要么处理事件。不要同时做四件事。
- **尽早提取。** 如果一个函数需要注释来解释其步骤，这些步骤应该成为独立的函数，并有描述性的名称。
- **优先纯函数。** 工具函数中避免副作用。副作用属于事件处理器、生命周期钩子或通用 Hooks。
- **按意图命名，而非按实现。** `fetchUserList` 比 `getData` 好。`handleSubmit` 比 `clickBtn` 好。
- **JSDoc 注释。** 超过 10 行的函数必须使用 JSDoc 注释。

### 提取启发式规则

- 如果一个函数需要注释来解释它的步骤 → 这些步骤应该成为独立的函数。
- 如果一个函数有嵌套条件超过 2 层 → 提取内部逻辑。
- 如果一个函数混合了异步 I/O 和数据转换 → 拆分为 `fetchX()` 和 `transformX()`。
- 如果一个函数被复制粘贴并做微小改动 → 提取公共部分，将差异参数化。
