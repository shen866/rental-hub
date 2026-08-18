# rental-hub

公寓租赁管理全栈 monorepo（pnpm workspace）。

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
│   │   ├── scripts/        # generate-openapi.ts
│   │   └── openapi.json    # 由脚本导出，供前端 codegen 使用
│   └── web/                # 前端（React + Vite）
│       └── src/
└── packages/
    └── api-client/         # OpenAPI 生成的客户端 + 类型（src/generated 为产物）
```

## 快速开始

需要一个可用的 PostgreSQL（项目不含数据库编排，只负责连接）。

```bash
pnpm install
cp apps/api/.env.example apps/api/.env.local  # 修改 DATABASE_URL 指向你的 PostgreSQL
pnpm codegen   # 导出 OpenAPI 并生成前端客户端（需要可连接的 PostgreSQL）
pnpm dev       # 并行启动 api(3006) 与 web(5173)
```

- 后端：`http://localhost:3006/api`，Swagger UI 在 `http://localhost:3006/api-docs`
- 前端：`http://localhost:5173`，开发期通过 Vite 代理把 `/api` 转发到 3006

非生产环境 TypeORM `synchronize` 自动建表；启动时自动预置 owner/manager/readonly 三个系统角色、内置 free 套餐，并按 `ADMIN_PHONE` / `ADMIN_PASSWORD`（默认 `19900000000` / `REDACTED`）确保平台管理员账号存在——该账号登录后进入运营后台 `/admin`（组织管理、用户系统角色、预设角色、套餐、系统配置、用量统计）。e2e 测试会在 `DATABASE_URL` 指向的实例上自动创建 `t_harness_test` 库（可用 `TEST_DATABASE_URL` 指定其他实例）。

## 常用命令（根目录）

| 命令             | 说明                                             |
| ---------------- | ------------------------------------------------ |
| `pnpm dev`       | 并行启动 api 与 web                              |
| `pnpm build`     | 构建所有包                                       |
| `pnpm test`      | 运行所有测试（当前仅 api）                       |
| `pnpm lint`      | lint 所有包                                      |
| `pnpm format`    | prettier 格式化                                  |
| `pnpm codegen`   | 导出 OpenAPI → 生成 `@rental-hub/api-client`     |
| `pnpm codegen:check` | 重新生成并校验契约产物是否已同步（CI 同款） |

针对单个包可用 `pnpm --filter <包名> <script>`，例如：

```bash
pnpm --filter @rental-hub/api test:e2e
pnpm --filter @rental-hub/web dev
pnpm --filter @rental-hub/api-client codegen
```

## 接口约定

- 全局前缀 `/api`（仅业务接口）；成功响应信封 `{ data: ... }`；错误响应 `{ statusCode, message }`
- 认证：`Authorization: Bearer <jwt>`；业务接口还需 `x-organization-id: <组织ID>` 头
- 权限：按资源 `view`/`manage`（如 `apartment:manage`），`*` 通配；系统管理员放行
- API 文档：Swagger UI `/api-docs`，OpenAPI JSON `/api-docs-json`

## OpenAPI 契约与代码生成

前端类型与请求函数不手写，统一由后端 Swagger 生成：

1. `pnpm --filter @rental-hub/api generate:openapi` 输出 `apps/api/openapi.json`
2. `pnpm --filter @rental-hub/api-client codegen` 生成 `packages/api-client/src/generated`（该目录已 gitignore）

生成产物通过 `packages/api-client/src/custom-instance.ts` 注入 `Authorization` / `x-organization-id` 头，并解包 `{ data: ... }` 响应信封。新增/修改后端接口后，重新执行 `pnpm codegen` 即可同步前端契约。

> **CI 契约检查**：`.github/workflows/contract-check.yml` 会在 PR / push 时重新生成 OpenAPI 与 api-client，若 `apps/api/openapi.json` 或 `packages/api-client/src/index.ts` 出现差异，则判定契约未同步并阻塞合并。
