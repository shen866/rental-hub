# 后端（apps/api）规范

NestJS 11 + TypeORM + PostgreSQL 16。修改本目录代码前必读本文档；monorepo 通用规范见根目录 `AGENTS.md`。

## 内部结构

```
apps/api/
├── src/
│   ├── modules/        # 业务域模块：apartments / auth / bills / checkouts / events /
│   │                   # expenses / identity / imports / investments（投资测算）/ landlords /
│   │                   # leases / ledger / master-leases / scheduling / setup / tenants
│   ├── common/         # decorators / dto / filters / guards / interceptors / utils
│   ├── config/         # app.config / database.config / env.validation（zod 校验）
│   ├── shared/         # database（TypeORM DatabaseModule、decimal transformer）、
│   │                   # 跨域共享词汇（如 rent-settlement-mode）
│   ├── database/       # data-source.ts + migrations（TypeORM 迁移）
│   └── health/         # 健康检查
├── test/               # e2e 测试（*.e2e-spec.ts，连真实 PostgreSQL）
├── scripts/            # docker-entrypoint.sh 等
└── openapi.json        # 由 generate:openapi 脚本导出，是前端 codegen 的输入
```

## 架构边界（`boundaries/dependencies`，error 级）

`src/modules/*` 下的每个目录是一个域，域之间禁止直接 import 对方的内部「行为层」实现（服务 / 控制器 / DTO / 工具函数）。分层约定：

- **数据层共享**：实体属共享数据层——TypeORM 关系图是全局的，实体文件归域所有（表结构归口），跨域 import `entities/**` 合法。
- **行为层跨域**只允许经四条通道：
  1. `events` 域的领域事件（跨域写联动）；
  2. 对方的 `*.module.ts` 模块类（仅限其 exports）；
  3. 对方的 `index.ts` 门面 barrel（仅导出服务/类型/纯函数，**严禁导出模块类**，避免 ESM 循环加载）；
  4. `identity/permissions.constants.ts` 共享权限常量。
- 跨域只读查询经对方的 Data 模块（如 `lease-data.module.ts`、`master-lease-data.module.ts`，本质是上述第 2 条通道的特例）。
- 规则已是 error 级（ESLint `boundaries/dependencies`，见根目录 `eslint.config.mjs`），新增跨域依赖必须走上述通道，CI 会直接拦截。
- 实体读取共享不等于可以跨域写入：`domain-writes/no-cross-domain-writes` 会拦截直接 Repository 写入。跨域变更必须调用数据归属域的公开服务；`eslint.config.mjs` 的 `allowFiles` 仅是存量豁免，随重构逐文件移除，禁止新增条目。
- 必须在请求数据库事务内完成的跨域变更使用同步公开服务；Outbox 事件只用于允许稍后处理的审计、通知、报表等下游。异步消费者必须等待处理完成、向 dispatcher 传递异常，并保证重复投递不会重复产生业务结果。

## 运行时架构要点

- 全局前缀 `api/v1`（ADR-003）：业务端点为 `/api/v1/staff/<域>/...`（运营端 controller 自带 `staff/` 前缀）；`/api/health`、`/api/health/ready`、Swagger（`/api/api-docs`）属基础设施，不带版本号（`app.setup.ts`）。
- 成功响应由 `TransformInterceptor` 统一包装为 `{ data: ... }`；错误由 `HttpExceptionFilter` 统一为 `{ statusCode, message }`。
- 全局守卫：`SystemReadyGuard`（未初始化时拦截）、`ThrottlerGuard`（60s/120 次）；鉴权用 `JwtAuthGuard` + `PermissionsGuard`，装饰器：`@Public()`、`@RequirePermissions(...)`、`@CurrentUser()`。
- 全局 `ValidationPipe({ whitelist: true, transform: true })`；启动时用 zod 校验环境变量（`config/env.validation.ts`）。
- 安全中间件：helmet；CORS 由 `CORS_ORIGINS` 控制；密码用 bcryptjs 散列。
- `@nestjs/schedule` 定时任务：`scheduling` 模块的账单生成（billing-schedule）。
- 生产容器启动时自动执行迁移（`RUN_MIGRATIONS=true`，entrypoint 默认），迁移失败进程退出、容器 unhealthy。

## 命令

- 单测：`pnpm --filter @rental-hub/api test`（Jest，`src/**/*.spec.ts`）
- 架构规则测试：`pnpm test:architecture`（Node test，验证自定义 ESLint 边界规则）
- e2e：`pnpm --filter @rental-hub/api test:e2e`（Jest + supertest，**连真实 PostgreSQL**；`maxWorkers: 1`，超时 60s）
- 迁移：`migration:generate` / `migration:run` / `migration:revert` / `migration:show`（基于 `src/database/data-source.ts`）；schema 变更一律走迁移文件
- 导出 OpenAPI 契约：`pnpm --filter @rental-hub/api generate:openapi`（契约工作流见根目录 AGENTS.md）

## 安全注意

- 生产数据库不映射宿主机端口（helmet / 限流 / CORS 默认配置见「运行时架构要点」）。
- 涉及鉴权/权限的改动，需同步检查对应守卫与 e2e 测试。

## 环境变量（后端）

模板见根目录 `.env.example`（环境变量统一放 monorepo 根目录）：

- `API_PORT`（默认 3006）、`JWT_SECRET`（部署必须换成强随机串）、`JWT_EXPIRES_IN`、`BCRYPT_SALT_ROUNDS`、`CORS_ORIGINS`（生产必填）、`SETUP_TOKEN`（可选，防初始化抢注）
- `DATABASE_URL`（开发指向 Docker 开发库）、`TEST_DATABASE_URL`（e2e 专用，必须是独立库）、`DB_SYNCHRONIZE`（生产必须 false）
