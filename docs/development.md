# 本地开发指南

[项目首页](../README.md) · [生产部署](../deploy/README.md)

首次搭建请从[安装依赖和配置环境](../README.md#分步安装和启动)开始。以下命令在仓库根目录的 Bash 中执行。

## 先确认当前环境

`pnpm dev` 首次创建 `.env.local`，以后保留原值。终端已导出的同名变量优先。修改连接后要重启开发进程。不要把本地口令、数据库备份或真实导入文件提交到 Git。

| 配置                         | 作用                                                                                                        |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | 宿主机执行迁移的连接。单组织模式也用它运行 API                                                              |
| `DEV_APARTMENT_DATABASE_URL` | 可选。指向已准备好的多租户库。根目录 `pnpm dev` 和 `pnpm dev:api` 用它运行 API 并设置 `APARTMENT_MODE=true` |
| `TEST_DATABASE_URL`          | 测试实例和临时库名前缀，独立于日常开发库                                                                    |
| `DB_PORT`                    | Docker 映射到宿主机的端口，默认 5432。变更时同步调整以上连接                                                |
| `API_PORT`、`WEB_HTTP_PORT`  | 默认 3006 和 5178。若设置了 `VITE_API_TARGET`，同时核对代理目标                                             |
| `DB_SYNCHRONIZE`             | 保持 `false`，通过迁移维护表结构                                                                            |

已配置的工作区直接运行 `pnpm dev`，再[检查启动结果](../README.md#4-验证启动结果)。以下步骤用于新建开发库或迁入数据，按需要选一条路径。

## 准备本地数据库

先完成[依赖安装与环境配置](../README.md#1-安装依赖并配置环境)。以下使用开发模板的默认 PostgreSQL 用户、端口和密码。若本地改过配置，须相应调整。先停掉本项目的前后端，保留数据库。执行下面的命令启动开发数据库，查看已有库和角色，避免重名。

```sh
pnpm db:dev
dev_db() {
  docker compose --env-file .env.local -f docker-compose.dev.yml exec -T postgres "$@"
}
dev_db psql -U postgres -d postgres -c '\l'
dev_db psql -U postgres -d postgres -c '\du'
```

保持同一终端，后续命令会用到上面的 `dev_db` 函数。按目标选择下一步，已有库请保留。

- [新建多租户开发库](#新建多租户开发库)
- [从备份恢复本地开发数据](#从备份恢复本地开发数据)
- [把现有单组织数据迁入独立库](#把现有单组织数据迁入独立库)

## 新建多租户开发库

先[启动本地数据库](#准备本地数据库)，再执行下列建库命令。已有恢复副本时跳过建库，直接[配置受限运行账号](#配置受限运行账号)。

```sh
dev_db createdb -U postgres -T template0 rental_hub_apartments_dev
```

### 配置受限运行账号

仅在角色不存在时执行下面的命令。已有合规角色可以复用，无需重置口令。

```sh
dev_db psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c 'CREATE ROLE rental_hub_dev_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS'
docker compose --env-file .env.local -f docker-compose.dev.yml exec postgres \
  psql -U postgres -d postgres -c '\password rental_hub_dev_app'
```

按提示两次输入新口令。可用 `openssl rand -hex 32` 在本地生成。编辑根目录 `.env.local`，**替换**已有的同名键，每个键保留一行。将 `YOUR_RUNTIME_PASSWORD` 替换成刚设置的口令。若使用含保留字符的密码，在连接串中进行 URL 编码。

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rental_hub_apartments_dev
DEV_APARTMENT_DATABASE_URL=postgresql://rental_hub_dev_app:YOUR_RUNTIME_PASSWORD@localhost:5432/rental_hub_apartments_dev
DB_SYNCHRONIZE=false
```

两个 URL 使用相同的本机地址、端口和库名，账号不同，不带查询参数。运行角色不能是数据库或表的所有者，也不能继承其他角色。如果目标是单组织数据副本，请转到[存量转换](#把现有单组织数据迁入独立库)，使用清单进行转换。

### 迁移表结构并授权

下列命令适用于空库和已启用多租户的恢复副本。按顺序执行，任一步失败都先核对错误再继续。

```sh
pnpm dev:setup
APARTMENT_RUNTIME_USER=rental_hub_dev_app pnpm --filter @rental-hub/api apartment:prepare
pnpm dev
```

看到「公寓独立经营」和「API 已就绪」后，按[启动检查](../README.md#4-验证启动结果)确认运行模式。日常只运行 `pnpm dev`。

## 从备份恢复本地开发数据

先[启动本地数据库](#准备本地数据库)。以下示例使用 PostgreSQL 自定义格式的 `.dump` 归档，恢复到全新数据库。只使用来源可信的开发备份。

**需要从本机原库制作备份时**，先停止原库上的写入与后台任务。核对原库名，以下示例为 `rental_hub`。已有备份可跳过这一步。

```bash
umask 077
mkdir -p backups
archive="backups/dev-$(date +%Y%m%d%H%M%S)-$$.dump"
dev_db pg_dump -U postgres -d rental_hub -Fc > "$archive"
```

**恢复到独立副本**时，若使用上一步的备份，请在同一终端继续。若已有归档，先设置 `archive=/实际路径/文件名.dump`。下面的命令会检查归档目录、创建新库并在单个事务中恢复数据。仅在全部成功后继续。

```bash
target="rental_restore_$(date +%Y%m%d%H%M%S)_$$"
echo "$target"
dev_db pg_restore --list < "$archive" > /dev/null &&
  dev_db createdb -U postgres -T template0 "$target" &&
  dev_db pg_restore -U postgres -d "$target" --no-owner --no-privileges \
    --exit-on-error --single-transaction < "$archive"
```

先在本地备份原 `.env.local`，再按下表修改连接。新连接的库名使用上面 `echo "$target"` 输出的完整名称。

| 原库与目标             | 操作                                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 单组织，继续单组织开发 | 更新 `DATABASE_URL`，移除 `DEV_APARTMENT_DATABASE_URL`，执行 `pnpm dev` 补齐表结构并启动                                    |
| 多租户，继续多租户开发 | [配置受限运行账号](#配置受限运行账号)，两条 URL 指向同一副本。恢复时未复制权限，需执行[迁移表结构并授权](#迁移表结构并授权) |
| 单组织，转换为多租户   | 继续下一节，先完成归属转换再启动服务                                                                                        |

## 把现有单组织数据迁入独立库

迁移会保留账号与密码，原登录会话失效。先确定平台管理员、每套公寓的所有者和成员，按 UUID 核对同名对象。建议先用脱敏副本演练。

1. 先[从备份恢复本地开发数据](#从备份恢复本地开发数据)，保留同一终端里的 `target` 和 `dev_db`。已有独立恢复副本时无需再次建库。将 `target` 设为该副本的完整库名。

2. [配置受限运行账号](#配置受限运行账号)，将 `.env.local` 中两个 URL 的库名都改为恢复库名。运行 `pnpm dev:setup` 补齐副本的表结构。此时不要启动 API。用以下只读查询核对名单。

   ```bash
   dev_db psql -U postgres -d "$target" -c 'SELECT id,account,"disabledAt" FROM users'
   dev_db psql -U postgres -d "$target" -c 'SELECT id,name,address,"deletedAt" FROM apartments'
   dev_db psql -U postgres -d "$target" -c 'SELECT code,name FROM roles'
   ```

3. 确认已创建仅本地使用的 `backups/` 目录。按[迁移清单格式](../deploy/README.md#迁移清单)新建 `backups/plan.json`。填写本次恢复库名及已确认的授权。执行转换并保存输出。

   ```bash
   umask 077
   APARTMENT_RUNTIME_USER=rental_hub_dev_app \
   APARTMENT_SNAPSHOT_PLAN="$PWD/backups/plan.json" \
     pnpm --filter @rental-hub/api apartment:prepare > "backups/$target.log" &&
     tail -n 1 "backups/$target.log"
   ```

4. 核对输出中的 `balances` 和 `quarantine`，比对各公寓的房间、租约、实际收付和两侧押金。没有可靠归属的记录保留在隔离表。核对通过后执行 `pnpm dev`，用原账号重新登录。逐套检查权限、房间数和经营流水。无需再次初始化。

转换只接受规定格式的独立恢复库。重复执行已完成的转换不会重新分配成员。若要调整原始映射并重做，使用保留的备份另建副本。若需回到单组织环境，先停止应用，保留新库，恢复原 `DATABASE_URL` 并移除 `DEV_APARTMENT_DATABASE_URL`，再启动。两套库的后续写入不会自动合并。

## 开发与验证

| 任务                                       | 根目录命令                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| 准备依赖、数据库和客户端，不启动应用       | `pnpm dev:setup`                                                         |
| 分开启动两端                               | 两个终端分别执行 `pnpm dev:api` 和 `pnpm dev:web`                        |
| 查看数据库日志、停止数据库                 | `pnpm db:dev:logs`、`pnpm db:dev:down`                                   |
| 全容器开发、查看日志、停止                 | `pnpm dev:docker`、`pnpm dev:logs`、`pnpm dev:down`                      |
| 查看或执行迁移                             | `pnpm db:show`、`pnpm db:migrate`                                        |
| 生成迁移草稿                               | `pnpm db:generate src/database/migrations/ChangeName`，审查 SQL 后再执行 |
| 修改后端接口后重新生成客户端               | `pnpm codegen`                                                           |
| 校验契约、静态检查、格式、类型、架构和单测 | `pnpm check`                                                             |
| 后端架构、单测、真实数据库集成和 HTTP 测试 | `pnpm test:api`，也可单跑 `pnpm test:integration` 或 `pnpm test:e2e`     |
| Excel 识别回归                             | `pnpm test:recognition`                                                  |

全容器模式使用 [Compose Watch](../docker-compose.dev.yml) 和容器内的 `postgres` 地址，使用 `DB_NAME` 指定的库。它不会执行宿主机的多租户连接切换。验证多租户请使用根目录 `pnpm dev`。两种模式默认占用相同端口，不要同时启动。

**接口变更**从 NestJS 控制器和 DTO 开始。运行 `pnpm codegen` 后提交 [openapi.json](../apps/api/openapi.json) 和 [客户端入口](../packages/api-client/src/index.ts) 的变更。生成目录 `packages/api-client/src/generated/` 不入库，前端直接使用生成的类型和 hooks。用 `pnpm codegen:check` 检查一致性。

**数据库测试**通过 `TEST_DATABASE_URL` 在测试实例创建每个文件专属的临时库，结束后清理。测试账号需要连接维护库 `postgres` 并创建数据库，多租户测试还会创建临时角色。只使用本地或专用测试实例。

**浏览器测试**先执行 `pnpm dev:setup`，然后运行以下命令。完整 CI 步骤见 [ci.yml](../.github/workflows/ci.yml)。

```sh
pnpm --filter @rental-hub/web exec playwright install --only-shell chromium
pnpm --filter @rental-hub/web test:browser
pnpm test:operations
```

## 常见问题

| 现象                         | 先检查                                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 页面仍是原来的单组织界面     | 对比 5178 与 3006 的 `/api/v1/setup/status`，确认代理连到本项目。检查启动日志、两条 URL 和终端导出的变量，重启后重新登录 |
| 提示数据库授权模式不匹配     | 核对库名、独立角色和 `apartment:prepare` 结果。不要手改 `system_state` 或关闭行级隔离                                    |
| 端口冲突或启动了另一份工作区 | 核对端口及 `VITE_API_TARGET`。需要独立实例时同时区分 `COMPOSE_PROJECT_NAME`、`DEV_DB_VOLUME` 和端口                      |
| 找不到生成的客户端           | 在根目录执行 `pnpm dev:setup`，接口有变更时执行 `pnpm codegen`                                                           |
