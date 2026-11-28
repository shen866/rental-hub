# 生产部署与运维

## 首次准备腾讯云主机

生产使用 Gitee Go 的「rental-hub 腾讯云部署」流水线。主机组和执行主机由[流水线配置](../.workflow/release.yml)指定。主机支持 Linux AMD64 或 ARM64，需要 Git、Docker Engine、Docker Compose v2.24 或以上、Bash、OpenSSL 和 curl。预留源码构建、新旧镜像和数据库备份所需的磁盘空间。

1. 确认 Gitee Go Agent 在线，运行账号能使用 Docker、读取 Gitee 仓库并写入 `/opt/rental-hub`。如需创建目录，由管理员执行 `sudo install -d -m 750 -o <部署账号> /opt/rental-hub`。
2. 用 Agent 账号在安装目录准备 Git 仓库。对新目录或已有发布数据但尚无 Git 仓库的目录，执行以下命令。已有仓库可用 `git -C /opt/rental-hub remote get-url origin` 核对地址。保留安装目录中的 `.env`、`releases/`、`releases.state` 和 `backups/`。

   ```sh
   git init /opt/rental-hub
   git -C /opt/rental-hub remote add origin git@gitee.com:shen0000/rental-hub.git
   ```

## 发布指定提交

1. 将待发布提交推到 GitHub 的 `main` 分支。GitHub 的 push Webhook 会触发 Gitee 拉取镜像。可用 `git ls-remote gitee refs/heads/main` 核对 Gitee 的提交号（本地远程名为 `gitee` 时）。
2. 在 Gitee Go 打开目标提交对应的流水线运行，核对提交号，手动执行「部署 production」。
3. Agent 拉取 Gitee 的 `main`，确认其历史包含流水线提交，再从该提交的临时工作树运行 `scripts/install-docker.sh /opt/rental-hub`。脚本在主机上构建 API 和 Web（含移动端）镜像。
4. 查看运行日志，确认备份、数据库迁移、应用切换和桌面端、移动端及 API 的健康检查全部成功。末行「运行版本」给出本次发布目录。

## 首次访问

`init.sh` 首次生成权限为 0600 的 `/opt/rental-hub/.env`，包含独立的数据库密码、JWT 密钥和初始化令牌。重复执行会使用已有文件。首次从服务器的受控终端查看 `SETUP_TOKEN`，通过 HTTPS 或 SSH 隧道打开页面，按向导创建组织与管理员。

将外层 HTTPS 反向代理的整站上游设为 `http://127.0.0.1:5178`，同时转发桌面、移动、API 和静态资源请求。若需改端口，编辑安装目录的 `.env` 中的 `WEB_HTTP_PORT`；`WEB_BIND` 控制监听地址。如需在独立主机验证子路径安装，可从仓库根目录运行 `VITE_BASE_PATH=/rental-hub/ ./scripts/install-docker.sh /opt/rental-hub` 构建子路径版本，此时外层代理需去掉 `/rental-hub/` 前缀再转发。Gitee 流水线默认按站点根路径构建。

数据库和 API 仅在 Compose 网络内提供服务。默认桌面入口为 `/`，移动入口为 `/mobile/`。

## 升级、回滚与排障

升级和安装复用同一脚本。顺序为取得发布锁、检查镜像并取得缺失的数据库镜像、等待 PostgreSQL、备份、一次性执行迁移、切换应用、检查两个前端的脚本和 API 就绪状态。迁移失败会中止切换。切换后检查失败会恢复原发布目录对应的镜像及 Compose 配置。

`releases.state` 第一行记录当前成功版本，第二行记录前一版。查看状态、日志和手动回滚可使用以下命令。

```sh
cd /opt/rental-hub
current=$(head -1 releases.state)
docker compose --env-file .env --env-file "$current/images.env" -f "$current/docker-compose.yml" ps
docker compose --env-file .env --env-file "$current/images.env" -f "$current/docker-compose.yml" logs --tail 100 api web
"$current/deploy/deploy.sh" rollback
```

首次安装失败时查看流水线中失败步骤的日志，修复原因后重新执行该提交的部署阶段。意外断电后若残留 `.deploy.lock` 空目录，先确认没有部署在运行，再执行 `rmdir /opt/rental-hub/.deploy.lock`。保留当前及前一发布目录和相应镜像。应用回滚会保留数据库变更，上线后新增迁移应允许上一应用版本运行。备份位于安装目录的 `backups/`，须同时保管安装目录的密钥文件。

## 备份与隔离恢复

```sh
cd /opt/rental-hub
current=$(head -1 releases.state)
"$current/deploy/backup.sh"
"$current/deploy/restore.sh" /opt/rental-hub/backups/<文件名>.dump
```

备份脚本使用 PostgreSQL 自定义归档格式，默认保留 30 天。可在 cron 或调用环境设置 `BACKUP_DIR`、`BACKUP_RETAIN_DAYS`、`AGE_RECIPIENT`（安装 age 后加密）、`RCLONE_REMOTE`（安装配置 rclone 后同步）。恢复加密备份时通过 `AGE_KEY_FILE` 指定私钥。恢复脚本创建独立的 `rental_restore_*` 数据库并输出库名；需要恢复业务时，先核对记录，暂停写入，备份当前库，将安装目录 `.env` 的 `DB_NAME` 指向已验收的恢复库，再运行当前发布的 `deploy/deploy.sh`。

### 权限目录升级前核对岗位

此次升级沿用现有角色。服务启动后会同步三个预置角色。所有者拥有全部权限，管理员可办理制单、调账、付款和付款纠错，运营人员可办理租务、抄表、收款和工单。运营人员的房间权限为只读，提醒按各岗位可查看的业务生成。

升级前在现有数据库执行以下只读查询，列出需要所有者核对的自定义角色和使用人数。

```sql
SELECT r.code, r.name, r.permissions, count(u.id) AS member_count
FROM roles r
LEFT JOIN users u ON u."roleId" = r.id
WHERE NOT r.system
  AND r.permissions && ARRAY['room:edit', 'room:manage', 'bill:manage',
                              'expense:manage', 'reminder:view']::text[]
GROUP BY r.id
ORDER BY r.name;
```

- 原有 `room:manage` 现在包含编辑资料、调目标租金、增减房间。仅有旧 `room:edit` 的岗位在升级后失去编辑能力。逐个决定授予完整管理还是仅查看房间。
- `bill:manage` 保留出账和登记收费项目；需要调整应收的岗位补选 `bill:adjust`。
- `expense:manage` 保留制单；调整单据、登记付款、冲正或追回分别勾选 `expense:adjust`、`disbursement:pay`、`disbursement:correct`。
- `reminder:view` 退出目录，按岗位已有的租约、账单、拿房合同、房间查看权决定提醒内容。
- 记录所有者确认的清单。升级后在「员工与角色」按清单更新自定义角色；包含失效码的角色可通过「修复权限」保存并填写原因。保存业务操作时会同时勾选所需查看权限。
