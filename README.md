# Rental Hub

公寓租赁管理系统 用于管理公寓、房间、租约和账务。项目通过 pnpm 工作区管理 NestJS API、React 客户端和共享 API 客户端。默认在本机运行前后端，用 Docker 运行 PostgreSQL 16。

[快速启动](#快速启动) · [常用命令](#常用命令) · [手工功能测试](#手工功能测试) · [上线验收](#上线验收)

## 快速启动

安装 Git、Node.js 22 和带 Compose v2 的 Docker，启动 Docker。以下命令都在包含 `pnpm-workspace.yaml` 的仓库根目录执行。使用 nvm 时按 [.nvmrc](.nvmrc) 安装 Node.js，已有 Node.js 22 可跳过第一行。

```sh
nvm install
corepack enable
pnpm --version
docker compose version
```

Corepack 按 [package.json](package.json) 选择 pnpm 10。首次启动前，先确定要连接哪个开发库。

| 当前环境                                 | 启动方式                                                                   |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| 刚拿到代码，使用默认空库                 | 直接执行下方命令，自动准备公寓库及受限账号                                 |
| 已有配置，确认指向空库或已迁移的多租户库 | 直接执行下方命令，复用已有的 `.env.local` 和数据                           |
| 已有 PostgreSQL 备份，想在本地接着开发   | 先[从备份恢复到独立开发库](docs/development.md#从备份恢复本地开发数据)     |
| 需要指定独立开发库                       | 先[新建独立开发库并授权](docs/development.md#新建多租户开发库)             |
| 要将已有单组织数据转为多租户             | 先[备份原库并在副本上转换](docs/development.md#把现有单组织数据迁入独立库) |

```sh
pnpm dev
```

[启动脚本](scripts/dev.mjs) 会在缺少 `.env.local` 时复制 [.env.example](.env.example)，按锁文件安装依赖，等待数据库就绪，执行待应用的迁移并准备公寓授权，按需生成 API 客户端，再并行启动 API 和客户端。看到「API 已就绪」后打开 [http://localhost:5178](http://localhost:5178)。

## 分步安装和启动

需要自定义端口、检查迁移或单独调试前后端时，按下面的顺序操作。已运行 `pnpm dev` 的工作区无需再执行一遍。

### 1. 安装依赖并配置环境

```sh
pnpm install --frozen-lockfile
test -f .env.local || cp .env.example .env.local
```

从根目录安装一次即可覆盖所有工作区。编辑 `.env.local`，确认 `DATABASE_URL` 和 `DEV_APARTMENT_DATABASE_URL` 分别使用同一开发库的迁移账号和受限运行账号，且 `DB_SYNCHRONIZE=false`。默认端口为 PostgreSQL 5432、API 3006、Web 5178。改端口时同步调整[数据库连接和前端代理](docs/development.md#先确认当前环境)。

### 2. 启动数据库并执行迁移

```sh
pnpm db:dev
pnpm db:show
pnpm db:migrate
pnpm db:show
```

`pnpm db:dev` 启动 [Docker 开发数据库](docker-compose.dev.yml)。`pnpm db:show` 中的 `[ ]` 表示待执行，`[X]` 表示已执行。`pnpm db:migrate` 按顺序运行[迁移文件](apps/api/src/database/migrations/)，空库会从基线建表，已有库只应用尚未执行的迁移。拉取包含新迁移的代码后也适用。

**迁移只作用于 `DATABASE_URL` 指向的库。** 从另一台机器带入已有记录需要单独[恢复备份](docs/development.md#从备份恢复本地开发数据)。下一步的 `pnpm dev:setup` 会自动准备默认受限账号和授权，详见[多租户开发步骤](docs/development.md#新建多租户开发库)。

### 3. 生成客户端并启动开发服务

```sh
pnpm dev:setup
```

该命令完成数据库授权，并按已提交的 [OpenAPI 契约](apps/api/openapi.json) 生成客户端。它不会启动前后端。

在两个终端中分别执行以下命令，两个进程都支持热更新。

| 终端 | 命令              | 默认地址                                       |
| ---- | ----------------- | ---------------------------------------------- |
| 后端 | `pnpm dev:api`    | [API 文档](http://localhost:3006/api/api-docs) |
| 前端 | `pnpm dev:client` | [Web 开发服务器](http://localhost:5178/)       |

### 4. 验证启动结果

```sh
curl -fsS http://localhost:3006/api/health/ready
curl -fsS http://localhost:5178/api/v1/setup/status
```

第一条检查 API 与数据库是否就绪，预期返回 `"status":"ok"`。第二条通过 Vite 代理访问 API。新库首次启动时 `data.initialized=false` 属于正常情况，可打开 [初始化页面](http://localhost:5178/setup)。初始化后以平台管理员登录。

按 Ctrl+C 停止开发服务。数据库会继续运行，执行 `pnpm db:dev:down` 可停止数据库并保留数据。下次开发直接运行 `pnpm dev`。

## 常用命令

| 任务                                   | 命令                                     |
| -------------------------------------- | ---------------------------------------- |
| 修改后端接口后重新导出契约并生成客户端 | `pnpm codegen`                           |
| 检查契约、代码规范、类型和单元测试     | `pnpm check`                             |
| 运行数据库集成测试和端到端测试         | `pnpm test:integration`、`pnpm test:e2e` |
| 构建前后端                             | `pnpm build`                             |

[开发指南](docs/development.md) 包含多租户建库、数据迁入、测试配置和常见故障处理。[部署与运维手册](deploy/README.md) 包含服务器安装、版本升级、备份、恢复和回滚。

## 手工功能测试

[手工功能测试用例](docs/acceptance/manual.md)共 570 条，包含 400 条 P0 和 170 条 P1。每条都列出前置条件、操作步骤和预期结果。日常回归可以从[功能索引](docs/acceptance/manual.md#功能索引)按页面或业务流程查找用例，优先验证 P0。

1. 按[测试准备](docs/acceptance/manual.md#测试准备)在隔离环境准备账号和合成数据。标有「协同」的场景可能需要特殊数据或环境配合。
2. 在浏览器中按步骤操作。例如验证收款时，提交后刷新页面，再从账单和收款记录核对金额与笔数。
3. 按用例编号记录测试版本、终端、实际结果和问题。仓库保存用例定义，本地执行表、截图和复测报告放在根目录的 `outputs/`，该目录已由 Git 忽略。

## 上线验收

发布前按[系统测试与上线验收方案](docs/acceptance/README.md)准备候选版本和隔离环境，依据[业务测试用例矩阵](docs/acceptance/cases.md)填写[执行记录](docs/acceptance/runs.csv)，在[上线评估报告](docs/acceptance/report.md)分别记录试点和正式切换结论。

## 代码与协作

| 路径                                        | 内容                                          |
| ------------------------------------------- | --------------------------------------------- |
| [apps/api](apps/api/)                       | NestJS 11、TypeORM、PostgreSQL 迁移及后台任务 |
| [apps/client](apps/client/)                 | React 19、Vite、Tailwind CSS 响应式页面       |
| [packages/api-client](packages/api-client/) | OpenAPI 生成的请求、类型与 React Query hooks  |
| [scripts/dev.mjs](scripts/dev.mjs)          | 本地开发启动入口                              |
| [deploy](deploy/)                           | 安装后的发布、备份、恢复和检查脚本            |

本地调试和定向验证见[后端说明](apps/api/README.md#定向验证)、[客户端开发指南](apps/client/README.md#定向验证)和[测试环境](docs/development.md#测试环境)。持续集成检查见 [CI 工作流](.github/workflows/ci.yml)。

界面设计见[前端设计系统](apps/client/DESIGN-SYSTEM.md)。使用智能体协作时，可查阅[仓库规则](AGENTS.md)、[后端规则](apps/api/AGENTS.md)和[前端规则](apps/client/AGENTS.md)。

业务术语、领域边界与状态转换见[领域模型](docs/domain/model.md)。需求和开发进度见 [Notion 项目进度](https://app.notion.com/p/43505f375f05811fb192f3af5227b7dc)。
