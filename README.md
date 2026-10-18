# rental-hub 开发手册

## 本地开发

前置（一次性）：

```bash
mise install        # Node 22 + pnpm 10.33；或 nvm use
pnpm install
```

本机需安装 Docker（开发数据库运行在容器中）。

### 启动

```bash
pnpm dev
```

`pnpm dev` 会生成 `.env.local`（如不存在）、启动 PostgreSQL、执行待应用迁移，并在宿主机并行启动两端：

- API：`http://localhost:3006/api`，Swagger：`/api/api-docs`
- Web：`http://localhost:5178`
- 停止数据库：`pnpm db:dev:down`

### 分步启动 / 容器化兜底

```bash
pnpm db:dev
pnpm db:migrate
pnpm dev:api
pnpm dev:web

# 完全容器化，仅用于复现环境或验证 Dockerfile
pnpm dev:docker
pnpm dev:down
pnpm dev:logs
```

`pnpm dev` 与 `pnpm dev:docker` 端口相同，不要同时运行。

### 常用命令

| 命令                 | 说明                                  |
| -------------------- | ------------------------------------- |
| `pnpm dev`           | 数据库 + 迁移 + 宿主 api/web          |
| `pnpm db:dev`        | 只启动开发数据库                      |
| `pnpm db:migrate`    | 执行迁移                              |
| `pnpm db:generate`   | 生成迁移（后续参数为输出路径）        |
| `pnpm dev:docker`    | 全 Docker 兜底                        |
| `pnpm lint:ci`       | 全仓库 ESLint（CI 同款，告警即失败）  |
| `pnpm typecheck`     | 全仓库类型检查                        |
| `pnpm format:check`  | Prettier 检查                         |
| `pnpm codegen`       | 重新导出 OpenAPI 并生成前端客户端     |
| `pnpm codegen:check` | 校验契约与生成产物是否最新            |
| `pnpm test`          | 各包单测                              |
| `pnpm test:e2e`      | 端到端测试（需 PostgreSQL，耗时较长） |

> 单测按文件/用例过滤执行；e2e 耗时长，不要自动运行全量。

## API 契约

链路：后端装饰器 → `apps/api/openapi.json` → orval → React Query hooks。

1. 改完后端接口后执行 `pnpm codegen`。
2. `packages/api-client/src/generated` 是产物、不入库；手写层是 `custom-instance.ts`。
3. `apps/api/openapi.json` 与 `packages/api-client/src/index.ts` 随接口一起提交；PR 审核时检查。

## CI / 发布

使用 Gitee Go，在腾讯云服务器上完成校验、构建和部署，不依赖 GitHub/TCR：

- `.workflow/ci.yml`：PR 触发，执行 `deploy/ci.sh`（lint / 类型 / 单测）。
- `.workflow/release.yml`：main 推送触发，依次执行：
  1. `deploy/ci.sh` 质量门禁；
  2. `deploy/build.sh` 本地构建 `rental-hub/{api,web}:sha-xxxxxxx`；
  3. `deploy/release.sh --env staging` 自动部署 staging；
  4. `deploy/release.sh --env production` 手动触发（Gitee Go 阶段 `trigger: manual`）。

```text
push main → 校验 → 本地构建镜像 → staging 自动 → production 手动
→ deploy.sh：备份 → 一次性迁移 → 切换镜像 → 健康门禁 → 失败自动回滚
```

- 服务器需安装 Gitee Go Agent，并配置主机组；把 `.workflow/*.yml` 里的 `YOUR_HOST_GROUP_ID` 换成实际主机组标识。
- 服务器需要 Docker、Node 22 + pnpm，仓库固定放在 `/opt/rental-hub`。
- 镜像只在服务器本地，不推 registry；`deploy.sh` 默认使用本地镜像。
- 回滚：`./deploy/deploy.sh --env production --rollback`。
- 迁移只做 expand（加表/加可空列），破坏性变更拆到下一次发布。
- 首次部署、Agent、备份恢复等运维步骤见 [deploy/README.md](deploy/README.md)。

## 环境变量

本地开发只需 `.env.local`（`pnpm dev` 自动生成），模板见 [.env.example](.env.example)。
服务器环境与 SOPS 配置见 [env/README.md](env/README.md)。
