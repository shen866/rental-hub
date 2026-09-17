# Agent Instructions

> 分层披露：本文档只含 monorepo 全局信息。修改具体端代码前，必须同时阅读该端的 `AGENTS.md`——`apps/api/AGENTS.md`（后端模块边界、运行时架构、命令与安全清单）、`apps/web/AGENTS.md`（前端专项规范）。越深层的规则越具体。

## 项目简介

本项目是公寓租赁管理系统的全栈 monorepo，采用 pnpm workspace（Node 22 + pnpm 10）：

- `apps/api`：NestJS 11 + TypeORM + PostgreSQL 16 后端（`@rental-hub/api`）
- `apps/web`：React 19 + Vite 8 前端 SPA（`@rental-hub/web`，UI 组件库为 antd 6）
- `packages/api-client`：由后端 OpenAPI 生成的 API 客户端与类型（orval + @tanstack/react-query，`@rental-hub/api-client`）

业务领域：公寓/房间、租客、租约、账单、抄表、收款、退房结算、业主（房东）、拿房合同（master-lease）、台账、数据迁移、初始化向导等。

## 目录结构

```
rental-hub/
├── apps/
│   ├── api/                    # 后端（NestJS），内部结构与专项规范见 apps/api/AGENTS.md
│   └── web/                    # 前端（React + Vite），专项规范见 apps/web/AGENTS.md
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

## API 契约工作流（重要）

前端不手写请求代码，链路为：**后端 NestJS 装饰器 → openapi.json → orval → React Query hooks**。

1. 修改后端接口后运行 `pnpm codegen`（会重建后端、导出 `apps/api/openapi.json`、用 orval 按 tags 拆分生成到 `packages/api-client/src/generated/`）。
2. `src/generated` 是产物、不入库；手写层是 `custom-instance.ts`（注入 `Authorization: Bearer`，解包统一响应 `{ data: ... }`，401 时清除 token 并跳转 `/login`，错误抛 `ApiError`）。
3. CI 的 `codegen:check` 会验证契约与产物一致，改接口忘跑 codegen 会导致 CI 失败。

## 代码规范

- 单一职责：一个组件只做一件事，一个函数只做一件事；事情太多就拆分。
- 代码语义化：禁止魔法数字，命名语义化。
- 优先组合而非重复：复用项目组件、工具函数和通用 Hooks，不要复制粘贴相似代码。
- 优先类型推断：尽可能依赖 TypeScript 类型推断；除非为了导出、清晰表达或类型收窄，避免显式类型注解或接口。
- ESLint：`typescript-eslint` 的 recommendedTypeChecked；未使用变量以下划线 `_` 开头豁免；`no-explicit-any` 关闭但测试文件外请保持类型安全。
- 提交前 lint-staged 会自动修复与格式化，`pnpm lint:ci` 是 CI 同款检查（告警即失败）。
- 后端模块间的架构边界规则（`boundaries/dependencies`，error 级强制）见 `apps/api/AGENTS.md`。

## 测试规范

- **不要自动运行全量 e2e 测试。** e2e 耗时长，仅在用户明确要求或发布前验证时执行。
- **每次修改逻辑代码后，只运行与之对应的单元测试**（按文件路径或测试名过滤），确认通过后即视为验证完成。例如后端 `pnpm --filter @rental-hub/api test -- <pattern>`（Jest）、前端 `pnpm --filter @rental-hub/web test -- <pattern>`（Vitest）。
- 单元测试同样遵循单一职责：一个测试只验证一个行为。
- 后端测试命令与约定见 `apps/api/AGENTS.md`；前端测试命令见 `apps/web/AGENTS.md`。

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
