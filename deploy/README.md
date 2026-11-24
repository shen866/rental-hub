# Docker 安装与运维

支持 Linux AMD64 和 ARM64 单机部署。准备 Docker Engine、Docker Compose v2.24 或以上、Bash、OpenSSL、curl；GitHub 自动部署还需要 SSH。数据库和 API 只在 Compose 网络内提供服务。默认 Web 入口为 `127.0.0.1:5178`，桌面端在 `/`，移动端在 `/mobile/`。

## 首次安装

用部署账号运行 Docker；若该账号没有安装目录的写权限，先由系统管理员执行 `sudo install -d -m 750 -o <部署账号> /opt/rental-hub`。按以下任一方式安装。

**从源码安装。** 在仓库根目录运行命令。此方式也可用来验证本地工作区。

```sh
./scripts/install-docker.sh /opt/rental-hub
```

**使用 GitHub 构建产物。** 在成功的 main CI 运行页面下载对应架构的 `rental-hub-amd64` 或 `rental-hub-arm64` artifact，解开外层 ZIP 后得到 `release.tgz`。在服务器执行以下命令。

```sh
mkdir -p /opt/rental-hub/releases
release=$(mktemp -d /opt/rental-hub/releases/release.XXXXXXXX)
tar xzf release.tgz -C "$release"
"$release/deploy/init.sh"
"$release/deploy/deploy.sh"
```

私有 GHCR 包需要先以**部署账号**运行 `docker login ghcr.io`，使用有对应包读取权限的账号和 `read:packages` 凭据。GitHub 自动部署同样使用服务器上该账号的 Docker 登录信息。

`init.sh` 首次生成权限为 0600 的 `/opt/rental-hub/.env`，包含独立的数据库密码、JWT 密钥和初始化令牌。重复执行会使用已有文件。首次从服务器的受控终端查看 `SETUP_TOKEN`，通过 HTTPS 或 SSH 隧道打开页面，按向导创建组织与管理员。

将外层 HTTPS 反向代理的整站上游设为 `http://127.0.0.1:5178`，同时转发桌面、移动、API 和静态资源请求。若需改端口，编辑安装目录的 `.env` 中的 `WEB_HTTP_PORT`；`WEB_BIND` 控制监听地址。源码安装可用 `VITE_BASE_PATH=/rental-hub/ ./scripts/install-docker.sh /opt/rental-hub` 构建子路径版本，此时外层代理需去掉 `/rental-hub/` 前缀再转发。GHCR 标准发布包按站点根路径构建。

## GitHub 自动发布

1. 启用 Actions，允许 main 发布任务向 Packages 写入。首次发布会创建该仓库对应的 API 和 Web 包。
2. 在仓库 **Settings → Environments → production** 配置下表，并限制生产分支为 main。将对应公钥加入部署账号的 `authorized_keys`；从可信渠道核对服务器 SSH 主机公钥。
3. PR 和 main 运行契约生成校验、格式、Lint、类型、架构、单元及 PostgreSQL E2E 检查。两种 CPU 架构各自构建生产镜像，执行空库安装、双端资源和 API 就绪检查、备份恢复。main 将同一批镜像推至 GHCR，并生成包含两个镜像摘要和提交 SHA 的架构发布包。
4. 在 **Actions → Deploy → Run workflow** 选择 main，输入成功 CI 运行的数字 ID（运行页面 URL 最后一段）。工作流核对来源和结果，识别服务器架构，经 SSH 传输对应发布包，执行安装或升级。首次部署会自动生成服务器配置。artifact 的可下载期限由仓库保留策略决定，长期保存版本可另存 `release.tgz`。

| GitHub production 设置       | 类型           | 用途                                                      |
| ---------------------------- | -------------- | --------------------------------------------------------- |
| `DEPLOY_HOST`、`DEPLOY_USER` | Variables      | SSH 主机名或 IPv4、部署账号                               |
| `DEPLOY_PORT`                | Variable，可选 | SSH 端口，默认 22                                         |
| `DEPLOY_SSH_KEY`             | Secret         | 部署账号专用 SSH 私钥                                     |
| `DEPLOY_KNOWN_HOSTS`         | Secret         | 已核验的完整 known_hosts 行，非 22 端口使用 `[host]:port` |

## 升级、回滚与排障

升级和安装复用同一脚本。顺序为取得发布锁、取得镜像、等待 PostgreSQL、备份、一次性执行迁移、切换应用、检查两个前端的脚本和 API 就绪状态。迁移失败会中止切换。切换后检查失败会恢复原发布目录对应的镜像及 Compose 配置。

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
