# 部署与运维手册

[项目首页](../README.md) · [本地开发](../docs/development.md) · [发布脚本](deploy.sh)

这份手册适用于仓库自带的 Docker Compose 部署。示例安装目录是 `/opt/rental-hub`，命令使用 Bash。首次安装可直接从源码操作，不依赖 Notion 或团队流水线。

| 场景                     | 操作                                            |
| ------------------------ | ----------------------------------------------- |
| 新服务器                 | [从源码安装](#从源码安装)，安装时自动准备公寓库 |
| 已有数据，要启用多租户   | [切换到多租户](#切换到多租户)，先在副本演练     |
| 例行发布、回滚、查看日志 | [升级与回滚](#升级与回滚)                       |
| 备份、恢复或核对增量     | [备份与隔离恢复](#备份与隔离恢复)               |

## 从源码安装

准备 Linux 主机、Git、Docker Engine、Docker Compose v2、Bash、OpenSSL 和 curl。部署账号需要使用 Docker、写入安装目录并能拉取基础镜像和依赖。为源码构建、新旧镜像、备份及恢复库预留空间。以下在已检出的项目根目录执行。

```sh
docker version
docker compose version
git rev-parse HEAD
./scripts/install-docker.sh /opt/rental-hub
```

[安装脚本](../scripts/install-docker.sh)构建当前工作区的 API 与 Web 镜像。发布前核对工作区和提交号。首次执行会生成安装目录的 `.env`，已有文件会保留。默认仅在服务器 `127.0.0.1:5178` 提供 Web 和同源 API，PostgreSQL 与 API 容器不直接发布端口。

安装末尾应看到「经营端、管理端入口和静态资源及 API 数据库就绪检查通过」和「运行版本」。后续命令从安装目录读取版本。**每次新开终端、升级或回滚后，重新执行下面的命令**，以便后续操作使用正确的发布目录。

```bash
cd /opt/rental-hub
current=$(head -n 1 releases.state)
export OPS_STATUS_DIR="$PWD/ops-status"
rh_compose() {
  docker compose --env-file .env --env-file "$current/images.env" \
    -f "$current/docker-compose.yml" "$@"
}
rh_compose ps
curl -fsS http://127.0.0.1:5178/api/health/ready
curl -fsS http://127.0.0.1:5178/api/v1/setup/status
```

| 安装目录内的文件   | 用途                                                                                    |
| ------------------ | --------------------------------------------------------------------------------------- |
| `.env`             | [init.sh](init.sh) 生成的数据库密码、JWT 密钥、初始化令牌和站点配置。限制访问并单独备份 |
| `releases/<版本>/` | 该版本的 Compose 文件、`images.env`、`base-path` 和部署脚本                             |
| `releases.state`   | 第一行是当前成功发布目录，第二行是上一版。首次发布成功后才有此文件                      |
| `backups/`         | 默认数据库归档目录。数据库在线数据使用 Docker 卷                                        |

### 服务初始化与域名

- 空库安装自动完成结构迁移与受限账号授权。就绪检查通过后，使用安装目录 `.env` 中的 `SETUP_TOKEN` 初始化首位平台管理员。
- 在服务器受控终端查看初始化令牌。可先从本机建立 SSH 隧道 `ssh -N -L 15178:127.0.0.1:5178 user@server`，然后访问 [本机转发地址](http://127.0.0.1:15178/)。
- 正式域名的 HTTPS 反向代理将页面、静态资源和 `/api/` 一起转发到 `http://127.0.0.1:5178`。监听地址和端口由 `WEB_BIND`、`WEB_HTTP_PORT` 配置。修改后重新执行发布并使用新的端口验证。
- 子路径部署可在源码目录运行 `VITE_BASE_PATH=/rental-hub/ ./scripts/install-docker.sh /opt/rental-hub`。外层代理需去掉该前缀再转发。后续构建保持相同的前缀。

## 只读运维

从管理端「系统运维」或站点前缀下的 `/admin/ops` 查看。页面可见时每 30 秒独立请求进程存活、数据库就绪和运维记录，单次等待最多 8 秒。最近成功时间只覆盖本次打开页面后的探针响应。首次进入需要可用的登录和权限服务。故障时保留站外探活，分别检查 `/api/health` 与 `/api/health/ready`。

发布脚本取得锁后记录发布或回滚的最终结果，发布失败后自动退回也记为失败。当前版本取自运行中的 API 镜像标签。备份记录反映整个脚本的结果，包含已配置的远端上传和轮换。超过 24 小时未更新会提示过期。隔离恢复单独记录核对结果，存在差异时按[恢复流程](#备份与隔离恢复)核实备份后的变更。

安装目录的 `ops-status/` 只保留每项任务最近一次完成的结果与 UTC 时间，界面按北京时间显示。使用当前版本脚本才能更新记录。未生成时显示暂无记录，格式错误或读取受阻时显示无法读取。写入失败只告警，旧结果可能保留，需核对完成时间。Compose 只读挂载该目录，禁止将备份、日志、安装根目录或 Docker 套接字挂入 API。

## 双前端部署验证

Web 镜像在根目录提供经营端，在 `/admin/` 提供管理端。外层代理必须保留 `/admin/`，不要把管理端深链改写到经营端首页。部署到子路径时，例如 `/rental-hub/admin/`，外层只去掉 `/rental-hub`。两个前端使用同一来源的登录凭据，均通过 `/api/` 访问服务。

- 发布器调用 [smoke.sh](smoke.sh) 检查两份入口、带前缀的 JS 与 CSS 地址、响应类型、管理端重定向、深链刷新、缺失资源 404 和数据库就绪。该步骤只读，不使用管理账号。
- 在预发布环境用无公寓的测试管理员访问 `/profile/users`，确认登录后进入 `/admin/accounts/users`，刷新仍显示用户列表。回经营端核对首页和个人资料，再从工作台打开「全部功能」，点击「切换到管理端」。使用测试账号，避免替换真实用户会话。
- 在装有工作区依赖和 Playwright Chromium 的测试机上运行 `E2E_DEPLOY_BROWSER=1 bash scripts/test-deployment.sh`，对脚本新建的空库自动执行上述浏览器检查。传入拆分前的旧版源码目录时，只按旧版流程初始化，升级后按新版本检查资源。
- 两端共用同一 Web 镜像。切换失败或手动回滚时，用目标版本自带的入口与检查脚本核对。回到拆分前的版本后从 `/system` 进入管理功能，不再使用 `/admin/`。

## 升级与回滚

发布前检查待执行的迁移。若包含 `0028`，按[台账月度汇总与核对](../apps/api/README.md#台账月度汇总与核对)评估锁表时间、安排维护窗口并核对回填结果。

旧单组织库必须先[迁移到独立副本](#切换到多租户)。当前版本会在结构迁移前拒绝直接升级已初始化的旧库。

**从源码升级**时，先取到待发布版本并核对提交，再次运行同一路径的安装命令。安装脚本会创建新发布目录。保留正在使用的版本、上一版本、对应镜像、配置文件和数据库卷。

**腾讯云自动发布**由 [systemd 定时器](tencent/rental-hub-auto.timer)驱动。[GitHub CI](../.github/workflows/ci.yml) 按事件和分支（拉取请求按编号）分组，新推送取消同组旧检查。定时检查与手工运行各自独立。

- [发布任务](tencent/auto_release.py)每次结束约 1 分钟后再次检查 Gitee 镜像。首次观察到新的 `main` 提交后等待 5 分钟，期间观察到其他提交则重新计时。只有 GitHub 与 Gitee 的 `main` 一致且该提交的 push CI 成功才构建。镜像延迟时先检查同步状态。
- 发布器与备份共用锁。构建后再次核对两个远端和 CI，再执行备份、迁移、切换和健康检查。新推送不会中断已开始的迁移，下一轮检查会处理新版本。
- 每个候选提交首次发布失败后最多再试 3 次。等待稳定、CI 未通过、预检发现锁忙或发布器明确报告锁忙均不计次数。达到上限后检查日志，修复并提交新版本。需要重试同一提交时先停定时器、等待任务结束，确认原因已消除后将发布账号 `~/.rental-hub-auto.json` 中对应提交的 `attempts` 改成 0，再启动定时器。
- 成功后保留最近 4 个受管成功版本（含当前版本）。仅清理受管旧版本目录及其 API、Web 镜像标签，跳过当前、回滚目标和其他发布仍引用的镜像。首次安装时仅接管与原成功记录一致的当前版本。手工版本、未登记的历史目录和失败构建应另行核查。

现有腾讯云主机已配置 `rentaldeploy` 账号、Gitee 只读密钥、源码仓库、`rentalbuild.slice` 和主机脚本 `/usr/local/bin/rental-hub-ci`、`/usr/local/bin/rental-hub-release`。更新定时任务前核对主机发布器的退出码约定。仅在未取得 `~/.release.lock` 且尚未开始发布时返回 `75`（例如用 `flock -n -E 75` 取得锁）。其他失败必须使用不同的非零退出码。这样即使备份在预检后抢先取得锁，轮询器也能退还本次尝试。主机发布器由服务器单独维护，以下安装命令只更新轮询器和定时任务。

```sh
sudo install -m 755 deploy/tencent/auto_release.py /usr/local/bin/rental-hub-auto
sudo install -m 644 deploy/tencent/rental-hub-auto.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable rental-hub-auto.timer
sudo systemctl restart rental-hub-auto.timer
sudo journalctl -u rental-hub-auto.service -n 60
```

回滚或维护前运行 `sudo systemctl stop rental-hub-auto.timer` 并等待正在执行的发布结束，完成后用 `sudo systemctl start rental-hub-auto.timer` 恢复。成功发布的提交保存在发布账号的 `~/.rental-hub-auto-revision`，手工回滚后不会自动重发该提交。手工发布也应使用发布账号，确保定时备份能读取版本目录和 `releases.state`。发布完成后通过实际域名验证登录、工作台和至少一笔历史业务。

### 排查发布失败

```bash
rh_compose ps
rh_compose logs --tail 100 postgres api web
cat releases.state
```

- 首次安装失败且没有 `releases.state` 时，从安装日志或 `releases/` 找到失败的发布目录，将 `current` 指向该目录后使用上面的 `rh_compose` 函数。检查镜像、磁盘、数据库和端口。
- 迁移失败会阻止应用切换。新版本健康检查失败时，脚本会尝试启动当前成功版本。没有成功版本时会停止 Web 和 API。
- 遇到 `.deploy.lock` 时先确认是否仍在部署。仅在确认部署已中断且锁目录为空时清理残留锁。

### 手动回滚

确认 `releases.state` 的第二行指向预期版本，且该版本的镜像和配置仍在。先备份，再回滚。

```bash
"$current/deploy/backup.sh" && "$current/deploy/deploy.sh" rollback
```

应用回滚会保留数据库结构和所有新交易。数据库启用公寓隔离后，手动回滚和健康检查失败后的自动回退都会检查目标发布的 `deploy/scope-version`。缺少标记或版本不兼容会拒绝切换。此时保留现场、暂停写入，使用兼容版本修复。不要手改数据库版本或复制版本标记绕过检查。

## 备份与隔离恢复

在安装目录执行。备份读当前数据库，恢复会新建 `rental_restore_<时间>_<进程号>` 库，不会自动切换流量。下面的两条命令分开执行，恢复时填入要验证的真实备份路径。

```bash
"$current/deploy/backup.sh"
```

```bash
"$current/deploy/restore.sh" /opt/rental-hub/backups/backup-YYYYMMDDTHHMMSSZ-PID.dump
```

[备份脚本](backup.sh)使用 PostgreSQL 自定义归档，默认保留 30 天。生产发布前会自动备份，日常定时备份需另行调度。定时任务每次从 `releases.state` 读取当前目录。下面这些变量在调用脚本的环境中设置。

| 变量                               | 作用                                                    |
| ---------------------------------- | ------------------------------------------------------- |
| `BACKUP_DIR`、`BACKUP_RETAIN_DAYS` | 备份位置与保留天数                                      |
| `AGE_RECIPIENT`                    | 安装 age 后使用指定接收者加密，文件扩展名为 `.dump.age` |
| `AGE_KEY_FILE`                     | 恢复加密备份使用的私钥，默认 `/etc/rental-hub/age.key`  |
| `RCLONE_REMOTE`                    | 使用已配置的 rclone 将归档同步到异地                    |

[恢复脚本](restore.sh)比较恢复库和当前库的月度资金、记录数和逐表摘要。差异输出中减号代表恢复库，加号代表当前库。比较存在差异会返回非零状态并保留恢复库供核查，备份后新增的正常业务也会形成差异。

**回到历史时点**时，保留历史副本和当前库，先查清误操作范围和需要保留的后续交易。**迁移前追平数据**时，停止所有写入及后台任务，再执行下列命令。它从当前库重取完整快照，创建另一套恢复库。它不会在旧快照上追加交易，也不会撤销源库中已经发生的误操作。

```bash
rh_compose stop web api
"$current/deploy/restore.sh" --refresh
```

记下本次输出的新库名。演练结束若继续使用原库、配置未改，执行 `rh_compose start api web` 并检查就绪状态。正式切换前还需完成迁移、权限恢复和对账。恢复过程使用 `--no-privileges`，多租户库必须重新准备运行角色和授权。

## 切换到多租户

使用已包含 `apartment:prepare` 的目标发布包。若原版本尚无转换命令，先构建新版，原地升级被拒绝后将下文的 `current` 指向新生成的发布目录，保留原发布记录。下列命令在安装目录的同一个 Bash 终端操作，按[从源码安装](#从源码安装)定义 `rh_compose` 并核对 `current` 指向目标包。先在独立环境演练。**不要把已初始化的单组织原库直接改为公寓模式。**

### 选择目标库

- **存量单组织**先按[备份与隔离恢复](#备份与隔离恢复)恢复一份独立副本。演练通过后，安排停写窗口，停止 API、任务和其他写入方，用 `--refresh` 创建最终副本，按最终库名更新清单并重新执行转换。
- **已启用多租户的备份**恢复到独立库后，使用原来的受限运行角色或在新实例上重建该角色，再运行无清单的 `apartment:prepare` 恢复授权。核对成员和任务状态后再切换。

### 迁移清单

仅存量单组织转换需要清单。准备一份只允许部署账号读取的 `plan.json`。以下为结构示例，库名和 UUID 必须换成恢复库的真实值。不要提交真实名单。

```json
{
  "database": "rental_restore_20261215090000_12345",
  "adminId": "11111111-1111-4111-8111-111111111111",
  "apartments": [
    {
      "apartmentId": "22222222-2222-4222-8222-222222222222",
      "ownerId": "33333333-3333-4333-8333-333333333333",
      "members": [
        {
          "userId": "44444444-4444-4444-8444-444444444444",
          "roles": ["partner"]
        }
      ]
    }
  ],
  "assignments": []
}
```

- `database` 要与当前恢复库完全一致。转换器只允许 `rental_restore_<数字>_<数字>` 形式的隔离库。用现有账号 UUID 指定首位平台管理员和每套公寓的所有者。
- `apartments` 逐套列全，包含停业和软删除公寓。仅在确实没有公寓时填写空数组，原费用档案保留在隔离表，有效名称用于新公寓。使用已激活且未停用的账号。所有者不用重复列入 `members`。成员的第一个岗位是主岗，合伙人 `partner` 不兼任其他岗位。
- `assignments` 用于人工核定的例外，每项有 `table`、`id` 和 `apartmentId`。允许的表和校验条件见[转换器](../apps/api/src/database/snapshot-scope.ts)。涉及共用支出、混合核销或归属冲突时先核实业务，切勿将整笔金额复制到多套公寓。

### 准备受限运行角色和目标库

以下以默认数据库管理员 `postgres` 和新运行角色 `rental_hub_app` 为例。已有合规角色无需重复创建或更换密码。运行账号不能拥有数据库和业务表，也不能是超级用户、具有绕过行级安全的权限或继承其他角色。

```bash
rh_compose exec postgres psql -U postgres -d postgres \
  -c 'CREATE ROLE rental_hub_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS'
rh_compose exec postgres psql -U postgres -d postgres -c '\password rental_hub_app'
```

使用独立随机口令，可用 `openssl rand -hex 32` 生成。以下函数在子 shell 内向一次性容器传递迁移连接，避免在常驻应用中使用建表账号。示例适用安装脚本生成的十六进制数据库密码。不要开启命令跟踪。

```bash
rh_prepare_db() (
  set -eu
  target_db=${1:?需要目标库名}
  [[ "$target_db" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]] || exit 2
  DATABASE_URL=$(rh_compose exec -T postgres sh -ec \
    'printf "postgresql://%s:%s@postgres:5432/%s" "$POSTGRES_USER" "$POSTGRES_PASSWORD" "$1"' sh "$target_db")
  export DATABASE_URL
  rh_compose run --rm --no-deps -T -e DATABASE_URL api migrate
  if [[ -n "${2:-}" ]]; then
    rh_compose run --rm --no-deps -T -e DATABASE_URL \
      -e APARTMENT_RUNTIME_USER=rental_hub_app \
      -e APARTMENT_SNAPSHOT_PLAN=/tmp/plan.json --entrypoint sh api \
      -ec 'umask 077; cat > /tmp/plan.json; exec /app/entrypoint.sh apartment:prepare' < "$2"
  else
    rh_compose run --rm --no-deps -T -e DATABASE_URL \
      -e APARTMENT_RUNTIME_USER=rental_hub_app api apartment:prepare
  fi
)
```

只执行与当前场景对应的命令。目标库名替换为本次实际值。任一步失败都先停止切换并核查日志。

| 目标                 | 命令                                                            |
| -------------------- | --------------------------------------------------------------- |
| 单组织恢复副本       | `rh_prepare_db rental_restore_20261215090000_12345 ./plan.json` |
| 已是多租户的恢复副本 | `rh_prepare_db rental_restore_20261215090000_12345`             |

### 对账与切换

1. 单组织转换完成后查看输出的 `balances` 和 `quarantine`。按公寓和月份核对单据数、应收应付、实收实付、退款及两侧押金。逐项核对隔离表中的历史文件、人员、审计和任务。重复转换只复核已迁移的数据和授权，不会重新分配人员。
2. 确保旧应用和其他写入方已停止，留存原库、备份及原配置。在安装目录的 `.env` 中更新下列两项。把两处库名都替换为同一目标库名，使用运行角色的真实密码。保留原有数据库管理员配置、JWT 密钥及初始化令牌。

   ```dotenv
   DB_NAME=rental_restore_20261215090000_12345
   APARTMENT_DATABASE_URL=postgresql://rental_hub_app:YOUR_RUNTIME_PASSWORD@postgres:5432/rental_restore_20261215090000_12345
   ```

3. 运行 `"$current/deploy/deploy.sh"`，确认就绪检查通过，核对 `/api/v1/setup/status` 返回 `data.initialized=true`。已迁移的用户需要重新登录。
4. 开放写入前，验证平台管理员、所有者、只读成员的可见范围，逐寓抽查房间和流水、出账任务及历史附件。保留旧库供核对。切换后有新的业务写入时，回到旧库前必须逐项处理增量。
