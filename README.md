# Rental Hub

客户端设计依据见[移动端管理系统设计语言规范](docs/移动端管理系统设计语言规范.md)，开发约定见[响应式 UI 规范](apps/web/UI-GUIDELINES.md)。

公寓租赁管理系统。手机和桌面共用一个响应式 React SPA，通过生成的 OpenAPI 客户端访问 NestJS API，业务数据保存在 PostgreSQL 16。

## 业务文档

[用户故事](docs/用户故事.md)按经办职责列出目标和验收场景。[业务流程图](docs/业务流程图.md)展示从拿房到退出的操作顺序。[领域设计](docs/领域设计.md)说明合同、房态、资金和跨域写入规则。

## 本地开发

安装 Docker 和 nvm，在仓库根目录执行以下命令。

```sh
nvm install
corepack enable
pnpm dev
```

第一次启动会按锁文件安装依赖、从 `.env.example` 创建 `.env.local`、等待开发数据库、执行迁移、生成客户端，再启动 API 和 Web 两个支持热更新的进程。后续启动复用依赖和客户端缓存。按 Ctrl-C 停止应用，`pnpm db:dev:down` 停止数据库。

Vite 按浏览器请求转换模块，保留热更新。开发 API 将增量编译产物写入独立目录，构建或生成契约时可以保持服务运行。开发控制台显示 API 就绪地址、编译诊断、警告和错误；Swagger 文档在首次访问时生成。

| 入口         | 默认地址                           |
| ------------ | ---------------------------------- |
| 响应式客户端 | http://localhost:5178              |
| API 文档     | http://localhost:3006/api/api-docs |

首次打开前端，按向导创建组织和管理员。端口冲突时修改 `.env.local` 的 `API_PORT` 或 `WEB_HTTP_PORT`。调整 `DB_PORT` 时，同时修改 `DATABASE_URL` 和 `TEST_DATABASE_URL`；后者提供测试实例的连接信息和临时库名前缀。

| 开发操作                                   | 命令                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| 仅准备本地环境，随后按需启动单个应用       | `pnpm dev:setup`，再执行 `pnpm dev:web` 或 `pnpm dev:api`                            |
| 全容器热更新（与宿主模式共用端口和开发库） | `pnpm dev:docker`，另一个终端可执行 `pnpm dev:logs` 或 `pnpm dev:down`               |
| 生成、执行、查看迁移                       | `pnpm db:generate src/database/migrations/<Name>`、`pnpm db:migrate`、`pnpm db:show` |
| 更新接口后重新导出契约并生成客户端         | `pnpm codegen`；提交 `apps/api/openapi.json` 和 `packages/api-client/src/index.ts`   |
| 运行与 CI 相同的契约、静态、架构及单元检查 | `pnpm check`                                                                         |
| 运行全套后端测试                           | `pnpm dev:setup` 后执行 `pnpm test:api`                                              |

全容器模式在一个开发容器中生成客户端并启动 API 和 Web；Compose Watch 同步各端及共享包的源码。更新锁文件或 OpenAPI 后会重建容器。修改 Vite 配置、环境文件或其他构建配置后，重新运行 `pnpm dev:docker`。同机运行多套开发环境时，分别设置 `COMPOSE_PROJECT_NAME`、`DEV_DB_VOLUME` 和宿主端口。

## 后端测试

`pnpm test:api` 依次运行架构规则、后端单测、PostgreSQL 集成测试和 HTTP 端到端测试。按改动范围可单独运行其中一层。

| 验证内容                       | 根目录命令                           |
| ------------------------------ | ------------------------------------ |
| 模块依赖与跨域写入规则         | `pnpm test:architecture`             |
| 业务计算、服务分支与守卫       | `pnpm --filter @rental-hub/api test` |
| 真实迁移、事务和持久化结果     | `pnpm test:integration`              |
| 从 HTTP 请求到数据库的业务流程 | `pnpm test:e2e`                      |

数据库测试从环境变量或根目录 `.env.local` 读取 `TEST_DATABASE_URL`。账号需能连接同实例的 `postgres` 库并创建数据库。每个测试文件以 URL 中的库名为前缀创建唯一的临时库，执行项目迁移，结束时删除该临时库。同一文件内的用例共享数据库，各用例应自行准备所需数据。要单独复现一个用例，例如运行 `pnpm test:e2e --runTestsByPath test/auth.e2e-spec.ts -t 登录成功`。

## 生产部署

1. 将待发布提交推到 GitHub 的 `main` 分支，等待 Gitee 镜像同步到同一提交。
2. 在 Gitee Go 打开该提交对应的「rental-hub 腾讯云部署」流水线，核对提交号，手动执行「部署 production」。
3. 在运行日志中确认数据库备份、迁移、应用切换和健康检查成功。

首次配置腾讯云 Agent、初始化管理员、接入域名及回滚的步骤见[部署与运维手册](deploy/README.md)。
