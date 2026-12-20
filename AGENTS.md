# Agent Instructions

> 分层披露：本文档只含 monorepo 全局信息。修改具体端代码前，必须同时阅读该端的 `AGENTS.md`——`apps/api/AGENTS.md`（后端模块边界、运行时架构、命令与安全清单）、`apps/web/AGENTS.md`（响应式客户端规范）。越深层的规则越具体。

## 项目简介

本仓库采用 pnpm workspace（Node 22 + pnpm 10）：

- `apps/api`：NestJS 11 + TypeORM + PostgreSQL 16 后端（`@rental-hub/api`）
- `apps/web`：React 19 + Vite 8 响应式 SPA（`@rental-hub/web`），手机与桌面共用 antd-mobile 5、路由和业务页面
- `packages/api-client`：由后端 OpenAPI 生成的 API 客户端与类型（orval + @tanstack/react-query，`@rental-hub/api-client`）

## 项目文档与进度跟踪

开发与评审遵循当前分支各级 `AGENTS.md`。前端统一规范见 [apps/web/AGENTS.md](apps/web/AGENTS.md)，页面视觉与交互见[前端设计系统](apps/web/DESIGN-SYSTEM.md)。

- [领域模型](docs/domain/model.md)随代码维护，定义业务术语、领域边界与状态转换。
- 新版客户端重建（`apps/client`）的开发计划、进度、验证、验收和发布记录统一维护在 [新版客户端重建计划](docs/client-rebuild.md)，不在 Notion 跟踪。继续开发时先读该文件，收尾时更新同一文件。
- 其他需求及其实现文档只在 Notion 维护，包括[用户故事](https://app.notion.com/p/43405f375f0581c2b3efee35bdcea44b)、[功能索引](https://app.notion.com/p/43405f375f058147a4c7f45d6d647566)和功能分册。在[项目进度](https://app.notion.com/p/43505f375f05811fb192f3af5227b7dc)按验收目标记录进展、阻塞、验证和下一步。验收与生产发布分别记录。
- [README](README.md) 面向开发者，不含产品教程。保留[开发指南](docs/development.md)、[部署与运维手册](deploy/README.md)、各级 Agent 规则和前端规范。安装、初始化、运行、验证和恢复均不得依赖 Notion。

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
├── docs/domain/model.md       # 领域模型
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

首次开发按[开发指南](docs/development.md)配置公寓库和受限运行账号。旧单组织数据只允许在独立恢复副本中转换。GitHub CI 校验 PR 和 main。生产发布时推送到 GitHub 的 main，等 Gitee 镜像同步后，在对应的 Gitee Go 流水线运行中核对提交号并手动执行「部署 production」。腾讯云 Agent 从该提交构建并安装。首次配置、备份与恢复步骤见[部署与运维手册](deploy/README.md)。

## API 契约工作流（重要）

前端不手写请求代码，链路为：**后端 NestJS 装饰器 → openapi.json → orval → React Query hooks**。

1. 修改后端接口后运行 `pnpm codegen`（会重建后端、导出 `apps/api/openapi.json`、用 orval 按 tags 拆分生成到 `packages/api-client/src/generated/`）。
2. `src/generated` 是产物、不入库；手写层是 `custom-instance.ts`（注入 `Authorization: Bearer`，解包统一响应 `{ data: ... }`，401 时清除 token 并跳转 `/login`，错误抛 `ApiError`）。
3. `apps/api/openapi.json` 与 `packages/api-client/src/index.ts` 需随接口提交；GitHub Actions 运行 `pnpm codegen:check` 核对已提交的契约。

## Agent 本地测试运行规则

**按本次改动的风险选择能验证行为的最小测试范围，验证充分后停止。** 只考虑当前任务涉及的改动，工作区其他变更不触发额外回归。CI 继续执行现有检查，保留全部测试用例和断言。

| 改动或任务                               | 本地验证范围                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 只读分析、文档、注释、纯格式调整         | 检查相关内容和差异即可，默认不启动应用、数据库、构建或测试。                                               |
| 局部业务逻辑、工具函数、组件             | 优先检查变更文件并运行直接相关的单测。类型或接口变化时检查受影响的包，接口变更仍遵循上方契约工作流。       |
| 数据库迁移、约束、事务、并发、回滚或重放 | 运行对应的 PostgreSQL 集成测试，核对最终数据状态。                                                         |
| 鉴权、权限、公寓隔离或跨模块请求流程     | 检查相关守卫和受影响的 HTTP E2E 用例，覆盖允许与拒绝路径。                                                 |
| 页面布局、交互或跨端流程                 | 只验证受影响的页面、操作和视口。需要真实浏览器或前后端联动才能验证时，选对应场景，不默认跑整套浏览器验收。 |

- **运行时机**：同一批改动完成后集中验证。排错先复现并重跑失败用例，只有影响范围扩大或现有结果不足时才扩大范围。未改动相关代码、配置或环境时，复用已有结果。
- **全量回归**：仅在用户明确要求、需要复现 CI 故障，或公共基础设施变更影响广泛且定向验证不足时，运行必要的整套检查。提交、推送或任务收尾本身不触发 `pnpm check`、`pnpm test:api`、全量集成、E2E 或浏览器测试。
- **专项测试**：仅在用户明确要求对应专项或当前任务确需验证相应指标、场景时，运行 `test:load`、`test:scale`、`test:quarter`、`test:operations`。`pnpm test:e2e` 默认也会运行小规模负载、规模数据和三个月经营场景，局部回归必须按文件选择。
- **资源控制**：启动重型测试前说明验证目标和范围。优先用 Jest 的 `--runTestsByPath` 选文件，必要时用 `-t` 选用例。不要并行启动多套重型测试或与全量构建抢占资源，不提高仓库默认并发。汇报实际验证范围和仍未验证的相关风险。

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
