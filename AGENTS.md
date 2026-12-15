# Agent Instructions

> 分层披露：本文档只含 monorepo 全局信息。修改具体端代码前，必须同时阅读该端的 `AGENTS.md`——`apps/api/AGENTS.md`（后端模块边界、运行时架构、命令与安全清单）、`apps/web/AGENTS.md`（响应式客户端规范）。越深层的规则越具体。

## 项目简介

本仓库采用 pnpm workspace（Node 22 + pnpm 10）：

- `apps/api`：NestJS 11 + TypeORM + PostgreSQL 16 后端（`@rental-hub/api`）
- `apps/web`：React 19 + Vite 8 响应式 SPA（`@rental-hub/web`），手机与桌面共用 antd-mobile 5、路由和业务页面
- `packages/api-client`：由后端 OpenAPI 生成的 API 客户端与类型（orval + @tanstack/react-query，`@rental-hub/api-client`）

## 项目文档与进度跟踪

开发与评审遵循当前分支各级 `AGENTS.md`。前端统一规范见 [apps/web/AGENTS.md](apps/web/AGENTS.md)，页面视觉与交互见[页面设计规范](apps/web/UI-GUIDELINES.md)。

源码使用、开发、测试、部署和运维说明随代码版本保存在仓库。[README.md](README.md) 面向拿到源码的开发者，说明如何安装依赖、配置环境、迁移数据、启动和验证本地服务，不包含产品操作教程。详细步骤见[开发指南](docs/development.md)和[部署与运维手册](deploy/README.md)。拿到代码的开发者应能在没有 Notion 权限时完成安装、初始化、运行、验证和恢复。整理设计档案时保留这些文件、各级 `AGENTS.md` 和前端规范。

- 业务与系统设计文档放在 Notion。需求跟踪仍使用[项目总览](https://app.notion.com/p/43505f375f0581729dafcd619dbfe4ff)中的[项目进度](https://app.notion.com/p/43505f375f05811fb192f3af5227b7dc)，按验收目标记录进展、验证结果和下一步。验收与生产发布分别记录。
- 设计变更维护在[系统设计档案](https://app.notion.com/p/43405f375f0581fb9ddddf999d74792f)。查阅[领域设计](https://app.notion.com/p/43405f375f058191807bf3b7024cb9c8)和[用户故事](https://app.notion.com/p/43405f375f0581c2b3efee35bdcea44b)，从[功能索引](https://app.notion.com/p/43405f375f058147a4c7f45d6d647566)定位对应分册，在进度事项中关联设计链接。

Agent 新增、修改或删除文档须有用户明确要求或事先确认。发现需要同步的内容时，先说明涉及的 Notion 页面或仓库规范文件及改动范围。此规则同样适用于各端规范中的文档同步要求。

## 目录结构

```
rental-hub/
├── apps/
│   ├── api/                    # 后端（NestJS），专项规范见 apps/api/AGENTS.md
│   └── web/                    # 响应式客户端，专项规范见 apps/web/AGENTS.md
├── packages/
│   └── api-client/
│       ├── src/generated/      # orval 产物（不入库，ESLint 忽略）
│       └── src/custom-instance.ts  # 自定义 fetch mutator：注入 Bearer Token、解包 { data }
├── docker-compose.yml          # 生产运行配置，使用发布目录指定的镜像
├── docker-compose.build.yml    # 生产源码构建覆盖，由安装脚本使用
├── docker-compose.dev.yml      # 开发数据库；--profile full 为容器化兜底
├── deploy/                     # 安装、备份、迁移、升级、恢复脚本
├── scripts/dev.mjs             # pnpm dev：数据库 + 迁移 + 宿主 api/web
├── .github/workflows/          # GitHub CI 校验代码、源码安装与恢复
├── .workflow/release.yml        # Gitee Go 手动部署到腾讯云
├── .nvmrc                        # Node 22 工具链锁定；pnpm 版本由 package.json 的 packageManager 经 corepack 提供
├── .env.example                # 环境变量模板（根目录 .env.local 为本地开发配置）
└── tsconfig.base.json
```

## 快速开始（开发模式）

安装 Docker，执行 `nvm install`、`corepack enable`。日常使用 `pnpm dev` 启动数据库、迁移、生成客户端并运行 API 和 Web。`pnpm dev:setup` 只准备依赖、数据库和客户端，适合随后单独启动某一端。全容器开发使用 `pnpm dev:docker` 开启 Compose Watch，`pnpm dev:down` 停止容器。

首次开发按[开发指南](docs/development.md)选择单组织或多租户环境。GitHub CI 校验 PR 和 main。生产发布时推送到 GitHub 的 main，等 Gitee 镜像同步后，在对应的 Gitee Go 流水线运行中核对提交号并手动执行「部署 production」。腾讯云 Agent 从该提交构建并安装。首次配置、备份与恢复步骤见[部署与运维手册](deploy/README.md)。

## API 契约工作流（重要）

前端不手写请求代码，链路为：**后端 NestJS 装饰器 → openapi.json → orval → React Query hooks**。

1. 修改后端接口后运行 `pnpm codegen`（会重建后端、导出 `apps/api/openapi.json`、用 orval 按 tags 拆分生成到 `packages/api-client/src/generated/`）。
2. `src/generated` 是产物、不入库；手写层是 `custom-instance.ts`（注入 `Authorization: Bearer`，解包统一响应 `{ data: ... }`，401 时清除 token 并跳转 `/login`，错误抛 `ApiError`）。
3. `apps/api/openapi.json` 与 `packages/api-client/src/index.ts` 需随接口提交；GitHub Actions 运行 `pnpm codegen:check` 核对已提交的契约。

## 代码规范

- **同一业务操作只维护一条现行流程。** 业务变更时同步移除被替代的入口、请求字段、状态分支和前端操作。
- **及时删除无用代码，禁止提交。** 修改过程中发现或产生的未使用导入、变量、函数、组件、样式、测试、配置，以及永远不会执行的分支和注释掉的功能代码，必须在本次修改中删除，不得留待以后清理或提交。注释只保留解释当前有效行为或必要约束的内容；不要用注释保存旧实现或尚未启用的功能。
- 单一职责：组件负责一个界面用例，服务负责归属域的业务操作。具体实现按各端规定的顺序组织。
- 命名沿用设计文档中的术语。数值涉及单位时在名称中写明，阈值使用有含义的常量。
- 克制抽取：共享代码限于业务无关的通用能力。业务规则保留在其所有者内部，已有领域写入口和生成的 API 契约继续作为唯一入口。
- 优先类型推断：尽可能依赖 TypeScript 类型推断；除非为了导出、清晰表达或类型收窄，避免显式类型注解或接口。
- ESLint：`typescript-eslint` 的 recommendedTypeChecked；未使用变量以下划线 `_` 开头豁免；`no-explicit-any` 关闭但测试文件外请保持类型安全。
- 提交前 lint-staged 会自动修复与格式化，`pnpm lint:ci` 是 CI 同款检查（告警即失败）。
- 后端模块间的架构边界规则（`boundaries/dependencies`，error 级强制）见 `apps/api/AGENTS.md`。

## 函数设计规则

- **一个函数，一个动作。** 要么获取数据、要么转换数据、要么渲染、要么处理事件。
- **优先纯函数。** 工具函数中避免副作用。副作用属于事件处理器、生命周期钩子或通用 Hooks。
- **按意图命名，而非按实现。** `fetchUserList` 比 `getData` 好。`handleSubmit` 比 `clickBtn` 好。
- **JSDoc 注释。** 超过 10 行的函数必须使用 JSDoc 注释。说明调用者需要知道的结果或约束，例如哪些写入必须一起提交。特殊实现的原因就近说明，例如为何加锁与加载关联要分两次查询。

### 实现内部的组织

- 复杂条件在使用处命名，例如同一组件的按钮与提交处理器共用 `canSubmit`。
- 流程内可用局部变量、提前返回、组件内处理器或服务私有方法表达步骤。行数、相似的代码形状和嵌套层数均不足以成为建立共享层的依据。
