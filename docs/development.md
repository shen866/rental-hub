# 本地开发指南

[项目首页](../README.md) · [生产部署](../deploy/README.md)

本文维护本地环境、数据库准备、调试和测试配置。默认环境可直接[快速启动](../README.md#快速启动)。以下命令在仓库根目录的 Bash 中执行。

## 分步安装和启动

需要自定义端口、检查迁移或单独调试前后端时，先按[快速启动](../README.md#快速启动)安装工具并选择数据库，再按下面的顺序操作。已运行 `pnpm dev` 的工作区无需再执行一遍。

### 1. 安装依赖并配置环境

```sh
pnpm install --frozen-lockfile
test -f .env.local || cp .env.example .env.local
```

从根目录安装一次即可覆盖所有工作区。编辑 `.env.local`，确认 `DATABASE_URL` 和 `DEV_APARTMENT_DATABASE_URL` 分别使用同一开发库的迁移账号和受限运行账号，且 `DB_SYNCHRONIZE=false`。默认端口为 PostgreSQL 5432、API 3006、Web 5178。改端口时同步调整[数据库连接和前端代理](#先确认当前环境)。

### 2. 启动数据库并执行迁移

仅对空库或已迁移的多租户开发库执行。已有单组织数据请走[独立副本转换流程](#把现有单组织数据迁入独立库)。

```sh
pnpm db:dev
pnpm db:show
pnpm db:migrate
pnpm db:show
```

`pnpm db:dev` 启动 [Docker 开发数据库](../docker-compose.dev.yml)。`pnpm db:show` 中的 `[ ]` 表示待执行，`[X]` 表示已执行。`pnpm db:migrate` 按顺序运行[迁移文件](../apps/api/src/database/migrations/)，空库会从基线建表，已有库只应用尚未执行的迁移。拉取包含新迁移的代码后也适用。

**迁移只作用于 `DATABASE_URL` 指向的库。** 从另一台机器带入已有记录需要单独[恢复备份](#从备份恢复本地开发数据)。下一步的 `pnpm dev:setup` 会自动准备默认受限账号和授权，详见[多租户开发步骤](#新建多租户开发库)。

### 3. 生成客户端并启动开发服务

```sh
pnpm dev:setup
```

该命令会准备依赖、迁移和数据库授权，并按已提交的 [OpenAPI 契约](../apps/api/openapi.json) 生成客户端。它不会启动前后端。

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

## 先确认当前环境

`pnpm dev` 首次创建 `.env.local`，以后保留原值。终端已导出的同名变量优先。修改连接后要重启开发进程。不要把本地口令、数据库备份或真实导入文件提交到 Git。

| 配置                         | 作用                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| `DATABASE_URL`               | 本地迁移、授权与离线转换使用。[启动脚本](../scripts/dev.mjs) 为 API 子进程换成受限连接 |
| `DEV_APARTMENT_DATABASE_URL` | 必填。API 使用同库的受限账号。模板默认口令由启动脚本随机生成                           |
| `TEST_DATABASE_URL`          | 测试实例和临时库名前缀，独立于日常开发库                                               |
| `DB_PORT`                    | Docker 映射到宿主机的端口，默认 5432。变更时同步调整以上连接                           |
| `API_PORT`、`WEB_HTTP_PORT`  | 默认 3006 和 5178。若设置了 `VITE_API_TARGET`，同时核对代理目标                        |
| `DB_SYNCHRONIZE`             | 保持 `false`，通过迁移维护表结构                                                       |

确认两条连接均指向空库或已完成公寓隔离的开发库后，运行 `pnpm dev`，再[检查启动结果](#4-验证启动结果)。以下步骤用于新建开发库或迁入数据，按需要选一条路径。

## 准备本地数据库

先完成[依赖安装与环境配置](#1-安装依赖并配置环境)。以下使用开发模板的默认 PostgreSQL 用户、端口和密码。若本地改过配置，须相应调整。先停掉本项目的前后端，保留数据库。执行下面的命令启动开发数据库，查看已有库和角色，避免重名。

```sh
pnpm db:dev
rental_dev_postgres() {
  docker compose --env-file .env.local -f docker-compose.dev.yml exec -T postgres "$@"
}
rental_dev_postgres psql -U postgres -d postgres -c '\l'
rental_dev_postgres psql -U postgres -d postgres -c '\du'
```

保持同一终端，后续命令会用到上面的 `rental_dev_postgres` 函数。按目标选择下一步，已有库请保留。

- [新建多租户开发库](#新建多租户开发库)
- [从备份恢复本地开发数据](#从备份恢复本地开发数据)
- [把现有单组织数据迁入独立库](#把现有单组织数据迁入独立库)

## 新建多租户开发库

默认空库直接运行 `pnpm dev`。启动脚本会将模板中的 `GENERATE_RUNTIME_PASSWORD` 替换为随机口令，并在常规授权时按需创建默认角色。已有角色不会重置口令。

另建独立库时，先[启动本地数据库](#准备本地数据库)，再执行下列建库命令。已有恢复副本时跳过建库，直接[配置受限运行账号](#配置受限运行账号)。

```sh
rental_dev_postgres createdb -U postgres -T template0 rental_hub_apartments_dev
```

### 配置受限运行账号

常规授权时，[准备脚本](../apps/api/src/database/prepare-apartment.ts) 可自动创建 `rental_hub_dev_app`，要求运行连接的口令为 64 位小写十六进制。已有合规角色可复用原口令。**带清单的离线转换不会自动建角色**。需要手动创建且角色不存在时，依次执行下列命令。

```sh
rental_dev_postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -c 'CREATE ROLE rental_hub_dev_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS'
docker compose --env-file .env.local -f docker-compose.dev.yml exec postgres \
  psql -U postgres -d postgres -c '\password rental_hub_dev_app'
```

按提示两次输入新口令。可用 `openssl rand -hex 32` 在本地生成。编辑根目录 `.env.local`，**替换**已有的同名键，每个键保留一行。将 `YOUR_RUNTIME_PASSWORD` 替换为实际运行口令。使用自动生成口令时保留原口令，只替换库名。若使用含保留字符的密码，在连接串中进行 URL 编码。

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rental_hub_apartments_dev
DEV_APARTMENT_DATABASE_URL=postgresql://rental_hub_dev_app:YOUR_RUNTIME_PASSWORD@localhost:5432/rental_hub_apartments_dev
DB_SYNCHRONIZE=false
```

两个 URL 使用相同的本机地址、端口和库名，账号不同，不带查询参数或片段。若配置了 `DB_NAME`，同步更新为目标库名。修改 Compose 配置不会重命名已有数据卷中的库。运行角色不能拥有目标数据库或公共 schema 中的表，不能是其他角色的成员，也不能拥有超级用户、建库、建角色、复制或绕过行级隔离的权限。如果目标是单组织数据副本，请转到[存量转换](#把现有单组织数据迁入独立库)，使用清单进行转换。

### 迁移表结构并授权

下列命令适用于空库和已启用多租户的恢复副本。按顺序执行，任一步失败都先核对错误再继续。

```sh
pnpm dev:setup
pnpm db:show
```

确认没有待应用的迁移后运行 `pnpm dev`。看到「公寓独立经营」和「API 已就绪」后，按[启动检查](#4-验证启动结果)核对 API 和前端代理。日常只运行 `pnpm dev`。

## 从备份恢复本地开发数据

先[启动本地数据库](#准备本地数据库)。以下示例使用 PostgreSQL 自定义格式的 `.dump` 归档，恢复到全新数据库。只使用来源可信的开发备份。

**需要从本机原库制作备份时**，先停止原库上的写入与后台任务。核对原库名，以下示例为 `rental_hub`。已有备份可跳过这一步。

```bash
umask 077
mkdir -p backups
archive="backups/dev-$(date +%Y%m%d%H%M%S)-$$.dump"
rental_dev_postgres pg_dump -U postgres -d rental_hub -Fc > "$archive"
```

**恢复到独立副本**时，若使用上一步的备份，请在同一终端继续。若已有归档，先设置 `archive=/实际路径/文件名.dump`。下面的命令会检查归档目录、创建新库并在单个事务中恢复数据。仅在全部成功后继续。

```bash
target="rental_restore_$(date +%Y%m%d%H%M%S)_$$"
echo "$target"
rental_dev_postgres pg_restore --list < "$archive" > /dev/null &&
  rental_dev_postgres createdb -U postgres -T template0 "$target" &&
  rental_dev_postgres pg_restore -U postgres -d "$target" --no-owner --no-privileges \
    --exit-on-error --single-transaction < "$archive"
```

先在本地备份原 `.env.local`，再按下表修改连接。新连接的库名使用上面 `echo "$target"` 输出的完整名称。

| 原库与目标             | 操作                                                                                                                        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 多租户，继续多租户开发 | [配置受限运行账号](#配置受限运行账号)，两条 URL 指向同一副本。恢复时未复制权限，需执行[迁移表结构并授权](#迁移表结构并授权) |
| 单组织，转换为多租户   | 继续下一节，先完成归属转换再启动服务                                                                                        |

## 把现有单组织数据迁入独立库

**仅在已初始化的单组织恢复副本上执行，保留原库和原备份。** 使用[转换器](../apps/api/src/database/snapshot-scope.ts)前核对恢复库名为 `rental_restore_<数字>_<数字>`。迁移会保留账号与密码，原登录会话失效。先确定平台管理员、每套公寓的所有者和成员，按 UUID 核对同名对象。建议先用脱敏副本演练。

1. 先[从备份恢复本地开发数据](#从备份恢复本地开发数据)，保留同一终端里的 `target` 和 `rental_dev_postgres`。已有独立恢复副本时无需再次建库。将 `target` 设为该副本的完整库名。

2. [配置受限运行账号](#配置受限运行账号)，将 `.env.local` 中两个 URL 的库名都改为恢复库名。确认终端没有覆盖配置的 `DATABASE_URL` 或 `APARTMENT_RUNTIME_URL`。仅运行 `pnpm db:migrate` 补齐副本的表结构。转换前不要运行会自动执行授权的 `pnpm dev:setup`。此时不要启动 API。用以下只读查询核对名单。

   ```bash
   rental_dev_postgres psql -U postgres -d "$target" -c 'SELECT id,account,"disabledAt" FROM users'
   rental_dev_postgres psql -U postgres -d "$target" -c 'SELECT id,name,address,"deletedAt" FROM apartments'
   rental_dev_postgres psql -U postgres -d "$target" -c 'SELECT code,name FROM roles'
   ```

3. 若目录尚不存在，先运行 `mkdir -p backups`。按[迁移清单格式](../deploy/README.md#迁移清单)新建 `backups/plan.json`。填写本次恢复库名及已确认的授权。执行转换并保存输出。

   ```bash
   umask 077
   APARTMENT_RUNTIME_USER=rental_hub_dev_app \
   APARTMENT_SNAPSHOT_PLAN="$PWD/backups/plan.json" \
     pnpm --filter @rental-hub/api apartment:prepare > "backups/$target.log" &&
     tail -n 1 "backups/$target.log"
   ```

4. 核对输出中的 `balances` 和 `quarantine`，比对各公寓的房间、租约、实际收付和两侧押金。没有可靠归属的记录保留在隔离表。核对通过后执行 `pnpm dev`，用原账号重新登录。逐套检查权限、房间数和经营流水。无需再次初始化。

转换只接受规定格式的独立恢复库。重复执行已完成的转换不会重新分配成员。若要调整原始映射并重做，使用保留的备份另建副本。当前版本只接受已完成公寓归属转换的数据库。两套库的后续写入不会自动合并。

## 开发与验证

| 场景                       | 根目录命令                                          |
| -------------------------- | --------------------------------------------------- |
| 查看数据库日志或停止数据库 | `pnpm db:dev:logs`、`pnpm db:dev:down`              |
| 全容器开发、查看日志、停止 | `pnpm dev:docker`、`pnpm dev:logs`、`pnpm dev:down` |

[全容器模式](../docker-compose.dev.yml) 使用 Compose Watch，容器内通过 `postgres:5432` 连接数据库。使用自定义库名时将 `DB_NAME` 与两条连接的库名保持一致。两种模式默认占用相同端口，切换前停止原服务。

### API 客户端与会话

[契约工作流](../AGENTS.md#api-契约工作流重要)中的 `pnpm codegen` 先构建后端并导出 OpenAPI，再由 [orval 配置](../packages/api-client/orval.config.ts)按标签生成 React Query 客户端，最后由[生成脚本](../packages/api-client/scripts/generate-index.mjs)更新包入口。

[统一请求层](../packages/api-client/src/custom-instance.ts)根据请求范围选择账号或目标公寓的 Bearer 凭据，校验会话绑定，解包成功响应的 `data`，将 HTTP 错误转为 `ApiError`。排查 401 时先核对请求范围和错误码：

- 只有请求对应的账号令牌仍是当前令牌时，才会清理本地登录信息并按应用基础路径跳转到登录页。
- 当前账号收到 `ACCOUNT_SESSION_INVALID` 时触发上述处理。其他 401 仅对非公寓请求触发，且排除 `/api/v1/staff/auth/` 下除 `/auth/profile` 外的认证操作。
- 公寓请求单独返回 401 时，若未报告账号会话失效，保留账号登录状态。检查目标公寓、会话绑定和授权上下文。

### 提交前工具

启用 [Git 提交钩子](../.husky/pre-commit)后，`lint-staged` 按[根目录配置](../package.json)处理匹配的暂存文件。TypeScript 文件运行 ESLint 自动修复和 Prettier，Markdown 等文件运行 Prettier。

`pnpm lint:ci` 调用各工作区的同名脚本。当前脚本未设置 `--max-warnings=0`，仅有警告不会使 ESLint 失败。规则级别和下划线前缀豁免范围以 [ESLint 配置](../eslint.config.mjs)为准。

## 测试环境

- 单测与架构规则测试可按[后端验证示例](../apps/api/README.md#定向验证)单独运行。
- PostgreSQL 集成和 HTTP E2E 使用 [TEST_DATABASE_URL](../apps/api/test/test-database.ts)。仅连接本地或专用测试实例，路径是临时库名前缀，须以字母或下划线开头，只含字母、数字和下划线。测试账号需能连接维护库 `postgres` 并创建数据库，涉及临时角色的测试还需相应建角色权限。不要给 API 运行账号增加这些权限。临时测试角色默认一小时有效，持续负载按测试时长加十分钟收尾时间与一小时取较大值，套件结束后随临时库清理。
- [Jest 配置](../apps/api/test/jest-postgres.cjs) 默认最多两个 worker、超时 60 秒。测试使用模板库，每个文件有独立临时库，结束时清理。优先按文件选择，整套 `pnpm test:e2e` 还包含负载、规模、季度和年度经营场景。
- 按[年度验收方案](acceptance/README.md)依次运行 `pnpm test:quarter` 和 `pnpm test:year`。季度用逐日任务验证调度，年度用固定合同及交易安排推进 12 个月，按业务日期调用出账服务和真实 HTTP 接口。两者各用独立临时库，均归入 CI 专项组。
- 工作台规模专项用 `pnpm test:workspace-scale`。串行验证 3 栋 300 间和 10 栋 2000 间的汇总、房间、租约和账单，核对数量与金额，记录 P50 和 P95。CI 在 PostgreSQL 专项组的其他用例结束后单独运行。
- 中、大规模回归用 `RENTAL_SCALE="medium large" pnpm test:scale`，每档独立临时库，预热后每个接口测量 20 次。造数事务按月出账，临时禁用位图扫描，保留触发器和外键。事务结束后用建库账号刷新临时库统计并断开，API 全程使用受限账号与默认查询配置。样本准备时间不计入接口 P95。失败时查看各项耗时、SQL 数和汇总的失败接口。
- 轮换并发用 `pnpm test:load`，默认 300 秒，另含单独的连接耗尽恢复场景。复现 35 秒窗口可用 `RENTAL_LOAD_SECONDS=35 pnpm test:load`。停机回归见[客户端断开与事务等待](../apps/api/test/request-drain.e2e-spec.ts)。
- 混合负载用 `pnpm test:mixed`，默认 300 秒。可用 `RENTAL_MIX_SECONDS=120 pnpm test:mixed` 短测，按完整窗口结束。每窗计划施压 20 秒，最后响应后至少留 10 秒低谷，慢轮延长窗口并记录超出预算的时间。可加 `RENTAL_MIX_EXPENSES=13340` 在同月预置已付费用（0 至 172800 笔，不计入新付款或投递量）。普通 CI 专项只跑一个不等待的窗口。完整长稳用 `pnpm test:soak`，固定连续 72 小时。使用不休眠的独立主机、独占测试库，保存标准输出和错误流，确认进程退出码。每个窗口五人分 20 轮并发共 100 次请求，目标 72 小时约 86.4 万次请求、17.28 万笔 1 元实付。预留数据库、日志和测试临时空间。
- 五档同月费用基准命令见[第七批复测](acceptance/history/performance.md#第七批同月费用增长回归)，本地模拟云端配额的执行计划见[第八批回归](acceptance/history/performance.md#第八批数据库限额回归)，月度汇总效果见[第九批回归](acceptance/history/performance.md#第九批月度增量汇总)。独立打包测试时一并包含 `apps/api/test/expense-month-audit.ts` 和 [原表核对脚本](../apps/api/scripts/check-expense-months.sql)，维护操作见[汇总与核对](../apps/api/README.md#台账月度汇总与核对)。
- 关注 JSON 行 `D5_SAMPLE`、`D5_DAY`、`D5_RESULT`。`routes` 按接口记录请求数、失败、超时及 P50、P95、最大耗时。`loadMs`、`overrunMs`、`recoveryMs` 分别为施压时长、超预算时长和采样前低谷时长。`dispatched`、`dispatchP95Ms`、`dispatchMaxMs` 按付款事件从创建至进程内投递统计，跨窗待投递在完成时计一次。`oldestPendingMs` 为全队列最老待投递年龄。按上海业务日归集，跨零点的窗口按发起日入账。超 60 秒无采样、事件积压超过五分钟、连续十个窗口连接或队列未回落、六个小时堆低值连续上升、日任务漏跑或重试、付款明细不符均需排查。结论须核对完整时长、三次跨日、主机监控与测试退出状态。进程被杀或休眠不能补拼短测。
- 严格恢复演练用 `pnpm test:recovery`。依赖 Docker Compose、jq、age 和 age-keygen。仅使用脚本临时项目及合成业务，临时密钥不复用生产密钥。第三笔确认后等待一分钟再备份，第五分钟写第四笔，检查截点、增量、刷新及恢复库读写。正式验收另核验实际定时器、异地副本和密钥取回，使用上个发布版本与候选版本演练。
- CI 取证用 `node scripts/check-release-jobs.mjs "$(git rev-parse HEAD)" jobs.json 补测.json`。每个输入为同一仓库同一提交的 GitHub Actions CI jobs 响应，含 jobs 数组、步骤和日志链接，分页逐文件传入。自动核对完整矩阵，按所在任务及完整步骤名核对契约、恢复、识别和工作台规模专项，缺失退出非零。清单离线核对，仍需复查链接、失败和跳过原因，确认成功补测晚于失败，记录签字。
- 浏览器测试按需运行 `pnpm --filter @rental-hub/client exec playwright install --only-shell chromium` 安装浏览器。命令和覆盖范围见[客户端开发指南](../apps/client/README.md#定向验证)。
- 本地按[仓库测试规则](../AGENTS.md#agent-本地测试运行规则)选最小验证范围。PR 仅改文档时仍执行静态检查。经营范围及公寓组合授权变更执行完整矩阵。CI 检查以[工作流](../.github/workflows/ci.yml)为准。

## 常见问题

| 现象                 | 排查                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 连接到错误的库或服务 | 检查终端已导出的变量、根目录 `.env.local` 和端口映射。对比 API 与前端代理的 `/api/v1/setup/status`                                                          |
| 运行角色登录失败     | 检查角色是否存在、口令与本地配置是否一致。重新生成环境文件不会更新 PostgreSQL 中的已有角色                                                                  |
| 公寓授权失败         | 核对迁移状态、目标库和[运行角色限制](../apps/api/src/database/apartment-runtime.ts)。已初始化的单组织库须先离线转换，禁止手改 `system_state` 或关闭行级隔离 |
| 恢复或对账失败       | 停止后续启动和切换。保留原备份、错误日志和失败副本，查明原因后另建新副本重试                                                                                |
| 找不到生成的客户端   | 已完成数据库准备时可单独运行 `pnpm --filter @rental-hub/api-client codegen`，按已导出的契约生成                                                             |
