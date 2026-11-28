# Agent Instructions

> 分层披露：本文档只含 monorepo 全局信息。修改具体端代码前，必须同时阅读该端的 `AGENTS.md`——`apps/api/AGENTS.md`（后端模块边界、运行时架构、命令与安全清单）、`apps/web/AGENTS.md`（桌面端规范）、`apps/mobile/AGENTS.md`（移动端规范）。越深层的规则越具体。

## 项目简介

本项目是公寓租赁管理系统的全栈 monorepo，采用 pnpm workspace（Node 22 + pnpm 10）：

- `apps/api`：NestJS 11 + TypeORM + PostgreSQL 16 后端（`@rental-hub/api`）
- `apps/web`：React 19 + Vite 8 桌面端 SPA（`@rental-hub/web`），使用 antd 6
- `apps/mobile`：React 19 + Vite 8 移动端 SPA（`@rental-hub/mobile`），使用 antd-mobile 5；与桌面端独立路由、UI 和构建
- `packages/api-client`：由后端 OpenAPI 生成的 API 客户端与类型（orval + @tanstack/react-query，`@rental-hub/api-client`）

业务领域：公寓/房间、租客、租约、账单、抄表、收款、退房结算、业主（房东）、拿房合同（master-lease）、台账、数据迁移、初始化向导等。

## 目录结构

```
rental-hub/
├── apps/
│   ├── api/                    # 后端（NestJS），专项规范见 apps/api/AGENTS.md
│   ├── web/                    # 桌面端（React + Vite），专项规范见 apps/web/AGENTS.md
│   └── mobile/                 # 移动端（独立 React + Vite），专项规范见 apps/mobile/AGENTS.md
├── packages/
│   └── api-client/
│       ├── src/generated/      # orval 产物（不入库，ESLint 忽略）
│       └── src/custom-instance.ts  # 自定义 fetch mutator：注入 Bearer Token、解包 { data }
├── docker-compose.yml          # 生产运行配置，使用发布目录指定的镜像
├── docker-compose.build.yml    # 生产源码构建覆盖，由安装脚本使用
├── docker-compose.dev.yml      # 开发数据库；--profile full 为容器化兜底
├── deploy/                     # 安装、备份、迁移、升级、恢复脚本与运维手册
├── scripts/dev.mjs             # pnpm dev：数据库 + 迁移 + 宿主 api/web/mobile
├── .github/workflows/          # GitHub CI 校验代码、源码安装与恢复
├── .workflow/release.yml        # Gitee Go 手动部署到腾讯云
├── .nvmrc                        # Node 22 工具链锁定；pnpm 版本由 package.json 的 packageManager 经 corepack 提供
├── .env.example                # 环境变量模板（根目录 .env.local 为本地开发配置）
└── tsconfig.base.json
```

## 快速开始（开发模式）

安装 Docker，执行 `nvm install`、`corepack enable`。日常使用 `pnpm dev` 启动数据库、迁移、生成客户端并运行三个应用。`pnpm dev:setup` 只准备依赖、数据库和客户端，适合随后单独启动某一端。全容器开发使用 `pnpm dev:docker` 开启 Compose Watch，`pnpm dev:down` 停止容器。完整说明见 `README.md`。

GitHub CI 校验 PR 和 main。生产发布时推送到 GitHub 的 main，等 Gitee 镜像同步后，在对应的 Gitee Go 流水线运行中核对提交号并手动执行「部署 production」。腾讯云 Agent 从该提交构建并安装。首次配置、备份与恢复步骤见 `deploy/README.md`。

## API 契约工作流（重要）

前端不手写请求代码，链路为：**后端 NestJS 装饰器 → openapi.json → orval → React Query hooks**。

1. 修改后端接口后运行 `pnpm codegen`（会重建后端、导出 `apps/api/openapi.json`、用 orval 按 tags 拆分生成到 `packages/api-client/src/generated/`）。
2. `src/generated` 是产物、不入库；手写层是 `custom-instance.ts`（注入 `Authorization: Bearer`，解包统一响应 `{ data: ... }`，401 时清除 token 并跳转 `/login`，错误抛 `ApiError`）。
3. `apps/api/openapi.json` 与 `packages/api-client/src/index.ts` 需随接口提交；GitHub Actions 运行 `pnpm codegen:check` 核对已提交的契约。

## 代码规范

- **同一业务操作只维护一条现行流程。** 业务变更时同步移除被替代的入口、请求字段、状态分支和前端操作。
- **及时删除无用代码，禁止提交。** 修改过程中发现或产生的未使用导入、变量、函数、组件、样式、测试、配置，以及永远不会执行的分支和注释掉的功能代码，必须在本次修改中删除，不得留待以后清理或提交。注释只保留解释当前有效行为或必要约束的内容；不要用注释保存旧实现或尚未启用的功能。
- 单一职责：一个组件只做一件事，一个函数只做一件事；事情太多就拆分。修改前端 `.tsx` 文件时，检查该文件是否包含多个复杂 React 组件，如有则随本次修改拆分（详见 `apps/web/AGENTS.md` 的「组件文件拆分规范」）。
- 金额、日期和数量沿用所属业务的词汇。区分应收额、已收额与未分配余额，区分交租日与计费周期起点。数值涉及单位时在名称中写明，如 `leadDays`；补账期数上限等业务阈值使用有含义的常量。
- 优先组合而非重复：复用项目组件、工具函数和通用 Hooks，不要复制粘贴相似代码。
- 优先类型推断：尽可能依赖 TypeScript 类型推断；除非为了导出、清晰表达或类型收窄，避免显式类型注解或接口。
- ESLint：`typescript-eslint` 的 recommendedTypeChecked；未使用变量以下划线 `_` 开头豁免；`no-explicit-any` 关闭但测试文件外请保持类型安全。
- 提交前 lint-staged 会自动修复与格式化，`pnpm lint:ci` 是 CI 同款检查（告警即失败）。
- 后端模块间的架构边界规则（`boundaries/dependencies`，error 级强制）见 `apps/api/AGENTS.md`。

## 函数设计规则

- **一个函数，一个动作。** 要么获取数据、要么转换数据、要么渲染、要么处理事件。
- **优先纯函数。** 工具函数中避免副作用。副作用属于事件处理器、生命周期钩子或通用 Hooks。
- **按意图命名，而非按实现。** `fetchUserList` 比 `getData` 好。`handleSubmit` 比 `clickBtn` 好。
- **JSDoc 注释。** 超过 10 行的函数必须使用 JSDoc 注释。说明调用者需要知道的结果或约束，例如哪些写入必须一起提交。特殊实现的原因就近说明，例如为何加锁与加载关联要分两次查询。

### 提取启发式规则

- 如果一个函数需要注释来解释它的步骤 → 提取为有描述性名称的独立函数。
- 如果一个函数有嵌套条件超过 2 层 → 提取内部逻辑。
- 多个条件共同决定一个业务动作时，给判断起能回答业务问题的名字，如 `canVoidExpense`。同一端的按钮与提交处理器若执行相同判断，复用该条件。
- 如果一个函数混合了异步 I/O 和数据转换 → 拆分为 `fetchX()` 和 `transformX()`。
- 如果一个函数被复制粘贴并做微小改动 → 提取公共部分，将差异参数化。
