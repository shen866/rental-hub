# rental-hub-api

公寓租赁管理后端（NestJS 11 + TypeORM + PostgreSQL 16）。业务功能迁移自 tenant-hub 的公寓管理部分（不含 AI/agent 功能），数据模型与接口按 NestJS 实践重新设计。

## 功能范围

- **认证**：注册 / 登录 / 修改密码（JWT Bearer，改密后旧令牌失效）
- **组织与 RBAC**：多租户组织隔离（`x-organization-id` 头）、预置角色（owner/manager/readonly）+ 自定义角色、成员管理
- **公寓与房间**：公寓 CRUD、批量建房（房间号去重）、房间状态机（空置/已租/维护/自用）
- **租客**：独立租客档案，可按姓名/手机号检索
- **租约**：草稿/生效/退租状态机，租约附加费用，押金（房租/钥匙）账单联动
- **账单**：预付（租金+费用）/后付（水电）账期，水电抄表计费，PENDING 待抄表账单，收款分摊与抹零，作废与删除保护

## 目录结构

```
src/
├── main.ts / app.module.ts / app.setup.ts   # 全局配置（前缀/管道/过滤器/拦截器）
├── config/          # app.config.ts、database.config.ts
├── common/          # decorators/ filters/ guards/ interceptors/ utils/
├── modules/         # users / auth / organizations / apartments / tenants / leases / bills
└── shared/database/ # DatabaseModule、decimalTransformer
test/                # e2e 测试（真实 PostgreSQL）
```

## 快速开始

需要一个可用的 PostgreSQL（项目不含数据库编排，只负责连接）。

```bash
pnpm install
cp .env.example .env.local  # 修改 DATABASE_URL 指向你的 PostgreSQL
pnpm start:dev              # http://localhost:3006/api
```

非生产环境 TypeORM `synchronize` 自动建表；启动时自动预置 owner/manager/readonly 三个系统角色。e2e 测试会在 `DATABASE_URL` 指向的实例上自动创建 `t_harness_test` 库（可用 `TEST_DATABASE_URL` 指定其他实例）。

## 接口约定

- 全局前缀 `/api`；成功响应信封 `{ data: ... }`；错误响应 `{ statusCode, message }`
- 认证：`Authorization: Bearer <jwt>`；业务接口还需 `x-organization-id: <组织ID>` 头
- 权限：按资源 `view`/`manage`（如 `apartment:manage`），`*` 通配；系统管理员放行
- API 文档（Swagger UI）：`http://localhost:3006/api-docs`（OpenAPI JSON 在 `/api-docs-json`）

## 常用命令

| 命令             | 说明                             |
| ---------------- | -------------------------------- |
| `pnpm test`      | 单元测试（mock Repository）      |
| `pnpm test:e2e`  | e2e 测试（独立库 t_harness_test）|
| `pnpm lint`      | ESLint                           |
| `pnpm format`    | Prettier                         |
| `pnpm build`     | 构建到 dist/                     |
| `pnpm start:dev` | 开发模式启动                     |
