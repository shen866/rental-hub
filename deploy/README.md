# Docker 安装与运维

支持 Linux AMD64 和 ARM64 单机部署。准备 Docker Engine、Docker Compose v2.24 或以上、Bash、OpenSSL、curl、sha256sum；GitHub 自动部署还需要 SSH。数据库和 API 只在 Compose 网络内提供服务。默认 Web 入口为 `127.0.0.1:5178`，桌面端在 `/`，移动端在 `/mobile/`。

## 首次安装

用部署账号运行 Docker；若该账号没有安装目录的写权限，先由系统管理员执行 `sudo install -d -m 750 -o <部署账号> /opt/rental-hub`。按以下任一方式安装。

**从源码安装。** 在仓库根目录运行命令。此方式也可用来验证本地工作区。

```sh
./scripts/install-docker.sh /opt/rental-hub
```

**使用 GitHub 离线包。** 日常发布直接使用下方的 Actions 入口。手动安装时，从成功的 main CI 下载对应架构的 `rental-hub-offline-amd64` 或 `rental-hub-offline-arm64` artifact，将 ZIP 内的三个文件放在服务器同一目录，执行：

```sh
set -e
sha256sum -c SHA256SUMS
mkdir -p /opt/rental-hub/releases
release=$(mktemp -d /opt/rental-hub/releases/release.XXXXXXXX)
tar xzf release.tgz -C "$release"
docker load -i images.tar.gz
"$release/deploy/init.sh"
"$release/deploy/deploy.sh"
```

`init.sh` 首次生成权限为 0600 的 `/opt/rental-hub/.env`，包含独立的数据库密码、JWT 密钥和初始化令牌。重复执行会使用已有文件。首次从服务器的受控终端查看 `SETUP_TOKEN`，通过 HTTPS 或 SSH 隧道打开页面，按向导创建组织与管理员。

将外层 HTTPS 反向代理的整站上游设为 `http://127.0.0.1:5178`，同时转发桌面、移动、API 和静态资源请求。若需改端口，编辑安装目录的 `.env` 中的 `WEB_HTTP_PORT`；`WEB_BIND` 控制监听地址。源码安装可用 `VITE_BASE_PATH=/rental-hub/ ./scripts/install-docker.sh /opt/rental-hub` 构建子路径版本，此时外层代理需去掉 `/rental-hub/` 前缀再转发。离线发布包按站点根路径构建。

## Gitee Go 在腾讯云发布

Gitee Go 使用 `.workflow/release.yml`。将待发布的 `main` 同步到 Gitee 后，在 Gitee Go 的对应流水线运行中执行「部署 production」。Agent 在腾讯云本地构建镜像，并通过 `scripts/install-docker.sh` 执行备份、迁移、切换和健康检查。

1. 确认 Gitee Go 的主机组和主机与 `.workflow/release.yml` 一致。Agent 用户需要能运行 Docker、写入 `/opt/rental-hub`，并有权限从 Gitee 拉取源码。
2. 确保 `/opt/rental-hub` 是 Gitee 仓库的工作副本，且 `origin` 指向 Gitee。如果该目录已有 GitHub 离线发布的数据且没有 Git 工作副本，在服务器用 Agent 用户执行 `git init /opt/rental-hub`，再执行 `git -C /opt/rental-hub remote add origin git@gitee.com:shen0000/rental-hub.git`。发布会复用目录下已有的 `.env` 和发布状态。
3. 在本地执行 `git push gitee main:main`。Gitee Go 会为该提交创建流水线运行。确认提交号后执行部署，并查看构建和健康检查结果。

## GitHub 自动发布

1. 启用 GitHub Actions。腾讯云安全组、防火墙和 SSH 服务需允许 GitHub 部署 runner 连接。部署账号需能运行 Docker、写入 `/opt/rental-hub`。服务器预留压缩归档、新旧镜像与数据库备份所需磁盘空间。
2. 在仓库 **Settings → Environments → production** 配置下表，并限制生产分支为 main。将部署公钥加入部署账号的 `authorized_keys`，从可信渠道核对 SSH 主机公钥。
3. 合并后等待 main CI 成功。CI 为 AMD64 和 ARM64 分别打包 API、Web（含移动端）和 PostgreSQL 镜像，导入归档并验证安装、健康检查与隔离恢复。首次启用时需等待包含此工作流的 main CI 成功生成离线包。
4. 打开 **Actions → Deploy → Run workflow**，选择 main 并运行。工作流自动选取最近一次成功的 main push CI，识别服务器架构，下载对应离线包并经 SSH 上传。服务器核验校验和与提交号、导入镜像、备份数据库、执行迁移并切换应用。生产 Compose 使用本地镜像。首次安装会生成服务器配置。
5. 在 Deploy 运行页面查看各步骤的进度，展开安装步骤可分别查看备份、迁移、切换和健康检查日志。运行摘要记录选定提交、源 CI、架构和步骤结果。若 artifact 已过期，可重新运行最新 main CI 生成发布包。长期归档需同时保存三个文件。

| GitHub production 设置       | 类型           | 用途                                                      |
| ---------------------------- | -------------- | --------------------------------------------------------- |
| `DEPLOY_HOST`、`DEPLOY_USER` | Variables      | SSH 主机名或 IPv4、部署账号                               |
| `DEPLOY_PORT`                | Variable，可选 | SSH 端口，默认 22                                         |
| `DEPLOY_SSH_KEY`             | Secret         | 部署账号专用 SSH 私钥                                     |
| `DEPLOY_KNOWN_HOSTS`         | Secret         | 已核验的完整 known_hosts 行，非 22 端口使用 `[host]:port` |

## 升级、回滚与排障

升级和安装复用同一脚本。顺序为取得发布锁、检查本地镜像（源码安装会取得缺失镜像）、等待 PostgreSQL、备份、一次性执行迁移、切换应用、检查两个前端的脚本和 API 就绪状态。迁移失败会中止切换。切换后检查失败会恢复原发布目录对应的镜像及 Compose 配置。

`releases.state` 第一行记录当前成功版本，第二行记录前一版。查看状态、日志和手动回滚可使用以下命令。

```sh
cd /opt/rental-hub
current=$(head -1 releases.state)
docker compose --env-file .env --env-file "$current/images.env" -f "$current/docker-compose.yml" ps
docker compose --env-file .env --env-file "$current/images.env" -f "$current/docker-compose.yml" logs --tail 100 api web
"$current/deploy/deploy.sh" rollback
```

首次安装失败时直接在当次解包目录中重试 `deploy/deploy.sh`。意外断电后若残留 `.deploy.lock` 空目录，先确认没有部署在运行，再执行 `rmdir /opt/rental-hub/.deploy.lock`。保留当前及前一发布目录和相应镜像。应用回滚会保留数据库变更，上线后新增迁移应允许上一应用版本运行。备份位于安装目录的 `backups/`，须同时保管安装目录的密钥文件。

## 备份与隔离恢复

```sh
cd /opt/rental-hub
current=$(head -1 releases.state)
"$current/deploy/backup.sh"
"$current/deploy/restore.sh" /opt/rental-hub/backups/<文件名>.dump
```

备份脚本使用 PostgreSQL 自定义归档格式，默认保留 30 天。可在 cron 或调用环境设置 `BACKUP_DIR`、`BACKUP_RETAIN_DAYS`、`AGE_RECIPIENT`（安装 age 后加密）、`RCLONE_REMOTE`（安装配置 rclone 后同步）。恢复加密备份时通过 `AGE_KEY_FILE` 指定私钥。恢复脚本创建独立的 `rental_restore_*` 数据库并输出库名；需要恢复业务时，先核对记录，暂停写入，备份当前库，将安装目录 `.env` 的 `DB_NAME` 指向已验收的恢复库，再运行当前发布的 `deploy/deploy.sh`。
