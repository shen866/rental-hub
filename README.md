# Rental Hub

公寓租赁管理系统，用于管理公寓、房间、租约和账务。项目通过 pnpm 工作区管理 NestJS API、React 客户端和共享 API 客户端。默认在本机运行前后端，用 Docker 运行 PostgreSQL 16。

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

自定义端口、检查迁移或单独调试时，见[分步安装和启动](docs/development.md#分步安装和启动)。

## 常用命令

| 任务                                   | 命令                                     |
| -------------------------------------- | ---------------------------------------- |
| 修改后端接口后重新导出契约并生成客户端 | `pnpm codegen`                           |
| 检查契约、代码规范、类型和单元测试     | `pnpm check`                             |
| 运行数据库集成测试和端到端测试         | `pnpm test:integration`、`pnpm test:e2e` |
| 按 OpenAPI 生成客户端并构建前后端      | `pnpm build`                             |

[开发指南](docs/development.md) 包含多租户建库、数据迁入、测试配置和常见故障处理。[部署与运维手册](deploy/README.md) 包含服务器安装、版本升级、备份、恢复和回滚。

## 手工功能测试

按[功能索引](docs/acceptance/manual.md#功能索引)选择日常回归场景，执行与记录方法见[测试准备](docs/acceptance/manual.md#测试准备)。

## 上线验收

按[上线验收方案](docs/acceptance/README.md)准备候选版本、测试矩阵和签署材料。日常回归结果不能直接作为上线结论。

## 代码与协作

| 路径                                        | 内容                                          |
| ------------------------------------------- | --------------------------------------------- |
| [apps/api](apps/api/)                       | NestJS 11、TypeORM、PostgreSQL 迁移及后台任务 |
| [apps/client](apps/client/)                 | React 19、Vite、Tailwind CSS 响应式页面       |
| [packages/api-client](packages/api-client/) | OpenAPI 生成的请求、类型与 React Query hooks  |
| [scripts/dev.mjs](scripts/dev.mjs)          | 本地开发启动入口                              |
| [deploy](deploy/)                           | 安装后的发布、备份、恢复和检查脚本            |

本地调试和定向验证见[后端说明](apps/api/README.md#定向验证)、[客户端开发指南](apps/client/README.md#定向验证)和[测试环境](docs/development.md#测试环境)。持续集成检查见 [CI 工作流](.github/workflows/ci.yml)。

界面设计见[前端设计系统](apps/client/DESIGN-SYSTEM.md)和[页面组织与交互](apps/client/PAGE-STRUCTURE.md)。使用智能体协作时，可查阅[仓库规则](AGENTS.md)、[后端规则](apps/api/AGENTS.md)和[前端规则](apps/client/AGENTS.md)。

业务规则、术语、领域边界与状态转换见[领域模型](docs/domain/model.md)。经营任务见[用户故事](docs/domain/user-journeys.md)，小栖的工具和执行机制见[助手架构](docs/architecture/assistant.md)。需求和开发进度见 [Notion 项目进度](https://app.notion.com/p/43505f375f05811fb192f3af5227b7dc)。
