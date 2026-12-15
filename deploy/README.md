# 部署与运维手册

[项目首页](../README.md) · [本地开发](../docs/development.md) · [发布脚本](deploy.sh)

这份手册适用于仓库自带的 Docker Compose 部署。示例安装目录是 `/opt/rental-hub`，命令使用 Bash。首次安装可直接从源码操作，不依赖 Notion 或团队流水线。

| 场景                     | 操作                                                    |
| ------------------------ | ------------------------------------------------------- |
| 新服务器                 | [从源码安装](#从源码安装)，再根据需要选择单组织或多租户 |
| 已有数据，要启用多租户   | [切换到多租户](#切换到多租户)，先在副本演练             |
| 例行发布、回滚、查看日志 | [升级与回滚](#升级与回滚)                               |
| 备份、恢复或核对增量     | [备份与隔离恢复](#备份与隔离恢复)                       |

## 从源码安装

准备 Linux 主机、Git、Docker Engine、Docker Compose v2、Bash、OpenSSL 和 curl。部署账号需要使用 Docker、写入安装目录并能拉取基础镜像和依赖。为源码构建、新旧镜像、备份及恢复库预留空间。以下在已检出的项目根目录执行。

```sh
docker version
docker compose version
git rev-parse HEAD
./scripts/install-docker.sh /opt/rental-hub
```

[安装脚本](../scripts/install-docker.sh)构建当前工作区的 API 与 Web 镜像。发布前核对工作区和提交号。首次执行会生成安装目录的 `.env`，已有文件会保留。默认仅在服务器 `127.0.0.1:5178` 提供 Web 和同源 API，PostgreSQL 与 API 容器不直接发布端口。

安装末尾应看到「统一客户端资源及 API 数据库就绪检查通过」和「运行版本」。后续命令从安装目录读取版本。**每次新开终端、升级或回滚后，重新执行下面的命令**，以便后续操作使用正确的发布目录。

```bash
cd /opt/rental-hub
current=$(head -n 1 releases.state)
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

- **单组织安装**直接打开页面，使用安装目录 `.env` 中的 `SETUP_TOKEN` 完成组织和管理员初始化。
- **全新多租户安装**先不要提交初始化向导。先按下文准备空库，确认 `apartmentMode` 为 `true` 后再创建首位平台管理员。
- 在服务器受控终端查看初始化令牌。可先从本机建立 SSH 隧道 `ssh -N -L 15178:127.0.0.1:5178 user@server`，然后访问 [本机转发地址](http://127.0.0.1:15178/)。
- 正式域名的 HTTPS 反向代理将页面、静态资源和 `/api/` 一起转发到 `http://127.0.0.1:5178`。监听地址和端口由 `WEB_BIND`、`WEB_HTTP_PORT` 配置。修改后重新执行发布并使用新的端口验证。
- 子路径部署可在源码目录运行 `VITE_BASE_PATH=/rental-hub/ ./scripts/install-docker.sh /opt/rental-hub`。外层代理需去掉该前缀再转发。后续构建保持相同的前缀。

## 升级与回滚

**从源码升级**时，先取到待发布版本并核对提交，再次运行同一路径的安装命令。安装脚本会创建新发布目录。保留正在使用的版本、上一版本、对应镜像、配置文件和数据库卷。

**通过项目流水线发布**时，使用[现有 Gitee Go 配置](../.workflow/release.yml)。腾讯云主机组的 Agent 需能在 `/opt/rental-hub` 使用 Git 和 Docker，目录内的 Git 仓库须有可读的 `origin` 指向项目的 Gitee 镜像。新主机可在安装前准备该仓库，已有安装目录要保留原配置和发布记录。

仅在安装目录尚无 Git 仓库时，用部署账号执行下面的命令。已有仓库使用 `git -C /opt/rental-hub remote get-url origin` 核对地址。

```sh
git init /opt/rental-hub
git -C /opt/rental-hub remote add origin git@gitee.com:shen0000/rental-hub.git
git -C /opt/rental-hub ls-remote origin refs/heads/main
```

1. 推送到 GitHub 的 `main` 后确认 [CI](../.github/workflows/ci.yml) 通过，等待 Gitee 镜像同步。
2. 在 Gitee Go 的「rental-hub 腾讯云部署」中核对目标提交，手动执行「部署 production」。Agent 会核对该提交属于 `main` 历史，并在独立工作树构建。
3. 检查流水线日志中的备份、版本检查、迁移、应用切换和健康检查。发布完成后通过实际域名验证登录、工作台和至少一笔历史业务。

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

使用已包含 `apartment:prepare` 的发布版本。下列命令在安装目录的同一个 Bash 终端操作，先按[从源码安装](#从源码安装)定义 `current` 和 `rh_compose`。先在独立环境演练。**不要把已初始化的单组织原库直接改为公寓模式。**

### 选择目标库

- **新安装的空库**尚未完成向导。停止 Web 和 API，备份后使用当前空库。默认库名为 `rental_hub`。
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
- `apartments` 逐套列全，包含停业和软删除公寓。使用已激活且未停用的账号。所有者不用重复列入 `members`。成员的第一个岗位是主岗，合伙人 `partner` 不兼任其他岗位。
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

| 目标                 | 命令                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------- |
| 新安装的未初始化空库 | `rh_compose stop web api`，再执行 `"$current/deploy/backup.sh"` 和 `rh_prepare_db rental_hub` |
| 单组织恢复副本       | `rh_prepare_db rental_restore_20261215090000_12345 ./plan.json`                               |
| 已是多租户的恢复副本 | `rh_prepare_db rental_restore_20261215090000_12345`                                           |

### 对账与切换

1. 单组织转换完成后查看输出的 `balances` 和 `quarantine`。按公寓和月份核对单据数、应收应付、实收实付、退款及两侧押金。逐项核对隔离表中的历史文件、人员、审计和任务。重复转换只复核已迁移的数据和授权，不会重新分配人员。
2. 确保旧应用和其他写入方已停止，留存原库、备份及原配置。在安装目录的 `.env` 中更新下列三项。把两处库名都替换为同一目标库名，使用运行角色的真实密码。保留原有数据库管理员配置、JWT 密钥及初始化令牌。

   ```dotenv
   DB_NAME=rental_restore_20261215090000_12345
   APARTMENT_MODE=true
   APARTMENT_DATABASE_URL=postgresql://rental_hub_app:YOUR_RUNTIME_PASSWORD@postgres:5432/rental_restore_20261215090000_12345
   ```

3. 运行 `"$current/deploy/deploy.sh"`，确认就绪检查通过，核对 `/api/v1/setup/status` 返回 `apartmentMode: true`。空库此时才进行初始化。已迁移的用户需要重新登录。
4. 开放写入前，验证平台管理员、所有者、只读成员的可见范围，逐寓抽查房间和流水、出账任务及历史附件。保留旧库供核对。切换后有新的业务写入时，回到旧库前必须逐项处理增量。

若只做单组织恢复，确认恢复库状态与该模式相符后，仅更新 `DB_NAME` 并保持单组织配置，再按上述发布流程验证。
