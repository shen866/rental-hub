# 部署与运维手册

目标：Gitee 推送后，在腾讯云服务器本地完成校验、构建、部署，不依赖 GitHub 和镜像仓库。

## 1. 部署模型

```
Gitee push main
  → Gitee Go Host Agent（腾讯云 CVM）
      deploy/ci.sh      干净 worktree：codegen:check / lint / 类型 / 单测
      deploy/build.sh   本地构建 rental-hub/{api,web}:sha-<40 位完整 SHA>（web 镜像内含桌面端与移动端产物）
      release.sh production --tag sha-$GITEE_COMMIT  手动触发（Gitee Go 人工阶段）
          → deploy.sh：备份 → 一次性迁移 → 切换镜像 → 健康门禁 → 失败自动回滚
```

- 镜像只存在服务器本地，不推 TCR/GHCR。
- 服务器不执行 `pnpm build` 产物发布，镜像由 Dockerfile 多阶段构建。
- 迁移与应用启动解耦；应用容器启动时不迁移。

## 2. 流水线

| 文件                    | 触发       | 内容                          |
| ----------------------- | ---------- | ----------------------------- |
| `.workflow/ci.yml`      | PR 到 main | `deploy/ci.sh`                |
| `.workflow/release.yml` | push main  | 校验 → 构建 → production 手动 |

两个文件中的 `hostGroupID.ID` 当前配置为 `tx4c`，`hostID` 指向当前 CVM；主机组或主机变更时，同步替换所有任务中的对应值。

Gitee Go 计费：每个仓库 200 分钟免费，账号每月 500 分钟；超出需购买加时包。

## 3. 服务器初始化（一次性）

以下以 Ubuntu + `/opt/rental-hub` 为例。

```bash
# 1. Docker Engine + Compose 插件
#    推荐按官方文档安装：https://docs.docker.com/engine/install/
#    安装后确认 `docker compose version` 可用（不要用旧的 docker-compose v1）
sudo apt-get update
sudo apt-get install -y curl util-linux git

# 2. 部署用户（docker 组需重新登录才生效）
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG docker deploy
sudo mkdir -p /opt/rental-hub /opt/rental-hub-backups /etc/rental-hub
sudo chown -R deploy:deploy /opt/rental-hub /opt/rental-hub-backups /etc/rental-hub

# 3. 可选：SOPS / age
sudo apt-get install -y age
# sops 按发行版安装，确认 sops --version 可用

# 4. 拉取仓库（用部署用户执行）
sudo -iu deploy
git clone https://gitee.com/shen0000/rental-hub.git /opt/rental-hub
cd /opt/rental-hub

# 5. Node 22 + pnpm（用于 ci.sh）
#    用 nvm 安装（.nvmrc），corepack 提供 pnpm；确认 node -v / pnpm -v
```

> 2C2G 机器构建两个镜像会比较吃力，建议 2C4G 起步或加 swap。
> 构建和运行在同一台机器时，发布期间会短暂占用 CPU/内存；后续可把构建拆到独立小机器。
> 首次构建需要拉取 Docker Hub 基础镜像和 npm 依赖；国内机器建议配置 Docker 镜像加速，
> 或提前 pull `node:22-alpine`、`postgres:16-alpine`、`nginxinc/nginx-unprivileged:1.27-alpine`。
> api 运行镜像不再在构建期 `apk add`，构建过程不访问 Alpine 软件源
> （PID 1 的 init 由 `docker-compose.yml` 的 `init: true` 提供）。

### 安全组

- 22：仅自己/办公 IP。
- 80/443：按需开放，由宿主机 Nginx/Caddy 转发到 `WEB_HTTP_PORT`。
- 5432：不要开放。

### 子路径部署（可选）

默认按根路径 `/` 构建和访问。如果 80 端口还要挂其他服务，可以把应用放到子路径：

1. `.env` 增加 `VITE_BASE_PATH=/rental-hub/`
2. Caddy 增加前缀路由（`handle_path` 会去掉前缀再转发给 web 容器）：

```caddyfile
:80 {
    redir /rental-hub /rental-hub/
    handle_path /rental-hub/* {
        reverse_proxy 127.0.0.1:5178
    }
    # 其他服务...
}
```

3. 重新构建并部署。`build.sh` 会把 `VITE_BASE_PATH` 作为构建参数传给 web 镜像；前端会自动把资源、路由和 `/api/v1` 请求都挂到该前缀下，api 服务无需改动。

> 切回根路径：把 `VITE_BASE_PATH` 改成 `/`（或删掉）并移除 Caddy 前缀，然后重新构建部署。

### 移动端入口

移动端（`apps/mobile`）与桌面端共用同一个 `rental-hub/web` 镜像，没有独立容器：

- `apps/web/Dockerfile` 依次构建 web 和 mobile，mobile 产物放进 Nginx 的 `/usr/share/nginx/html/mobile/`
- 访问路径：`<VITE_BASE_PATH>/mobile/`（默认 `/mobile/`，子路径部署时为 `/rental-hub/mobile/`）
- `apps/web/nginx.conf` 内置 `/mobile/` 的 SPA fallback 与 `/mobile/assets/` 长期缓存
- mobile 的 API 请求通过 `VITE_API_BASE_PATH` 指回桌面端基路径，两个端共用同一套 API，API 服务无需改动

注意：新增 workspace 应用时，必须在 `apps/web/Dockerfile` 的 deps 阶段加一行 `COPY apps/<新应用>/package.json`，否则镜像内 `pnpm install --frozen-lockfile` 会因 lockfile 与 workspace 不一致而失败。

## 4. Gitee Go 主机组

1. Gitee 企业/仓库 → 流水线 → 开启 Gitee Go。
2. 企业设置 → 主机管理 → 新建主机组，选择「腾讯云 / 公网主机」，按页面命令在 CVM 安装 Agent。
3. 把主机组关联到 `rental-hub` 仓库。
4. 确认 Agent 运行用户有 Docker 权限，并且能读写 `/opt/rental-hub`。
5. 把 `.workflow/*.yml` 的 `hostGroupID.ID` 和 `hostID` 改成实际主机组与主机标识。
   主机组只绑定这一台 CVM：build 与 deploy 必须在同一台机器上共享本地镜像。

私有仓库需要在服务器配置只读部署公钥，保证 `ci.sh` 里的 `git fetch` 可用。

## 5. 环境变量

```bash
cd /opt/rental-hub
cp .env.example .env
chmod 600 .env
```

至少修改：

```dotenv
JWT_SECRET=<openssl rand -hex 32>
DB_PASSWORD=<强密码>
WEB_HTTP_PORT=5178
IMAGE_PREFIX=rental-hub         # 与 build.sh 的本地镜像前缀一致
BACKUP_DIR=/opt/rental-hub-backups
CORS_ORIGINS=https://your-domain.example
SETUP_TOKEN=<openssl rand -hex 32>
TRUST_PROXY=0                  # 按实际受信代理跳数设置，禁止填写 true
```

也可以使用 SOPS 加密环境文件，见 [env/README.md](../env/README.md)。

## 6. 首次部署

```bash
cd /opt/rental-hub

# 手动跑一遍流水线等价流程
./deploy/ci.sh --skip-git
./deploy/build.sh --skip-git
./deploy/release.sh --env production
```

或在 Gitee 页面手动执行 `rental-hub-release` 流水线。
首次部署完成后访问 `http://<host>:<WEB_HTTP_PORT>`，按向导初始化组织与管理员。
公网实例务必先配置 `SETUP_TOKEN`。

## 7. 日常发布与回滚

- 发布：合并 PR 到 main → Gitee Go 自动校验、构建 → 手动执行 production 阶段。
- 回滚：

  ```bash
  cd /opt/rental-hub
  ./deploy/deploy.sh --env production --rollback
  ```

- 回滚只切回上一个本地镜像，不重新构建；服务器需保留最近若干镜像，不要盲目 `docker image prune -a`。
- 迁移只做 expand；破坏性变更拆到下一次发布，否则旧镜像无法回滚。

## 8. 备份与恢复

### 预发布备份

`deploy.sh` 每次发布前执行 `pg_dump -Fc`，写入 `BACKUP_DIR`，保留最近 7 天。
配置 `AGE_RECIPIENT` 且安装 `age` 时会加密。

### 定时全量备份

```bash
# /etc/cron.d/rental-hub-backup
0 3 * * * deploy cd /opt/rental-hub && ./deploy/backup.sh
```

`backup.sh` 默认保留 30 天，支持 `RCLONE_REMOTE` 同步到对象存储。至少每季度做一次恢复演练。

### 隔离恢复与人工切换

**禁止直接对生产库执行 `pg_restore --clean`。** 恢复必须先进入随机新库，生产服务保持运行；`restore.sh` 不停止容器、不修改 `.env`，也不自动切换数据库。

```bash
cd /opt/rental-hub

# 明文或 .age 备份均可；脚本不落明文临时文件。
# 任一 SQL 错误都会使单事务恢复失败，并清理本次新建的隔离库。
RESTORE_OUTPUT=$(./deploy/restore.sh /opt/rental-hub-backups/backup-xxx.dump.age)
printf '%s\n' "$RESTORE_OUTPUT"
RESTORE_DB=$(printf '%s\n' "$RESTORE_OUTPUT" | sed -n 's/^✓ 隔离恢复完成：//p')
test -n "$RESTORE_DB"
```

`restore.sh` 使用 `pg_restore --exit-on-error --single-transaction`，不会留下半恢复库。随后在隔离库执行目标版本迁移并验收。以下命令中的 `DATABASE_URL` 仅注入一次性容器；密码含 URL 特殊字符时，应先生成正确转义的连接串，不要改写生产 `.env`：

```bash
# 普通 .env 部署先在当前 shell 读取连接参数；SOPS 部署使用解密后的环境文件。
set -a; . ./.env; set +a
export IMAGE_PREFIX=rental-hub
export IMAGE_TAG=$(cat deploy/.state/current)
export RESTORE_DATABASE_URL="postgresql://${DB_USER:-postgres}:${DB_PASSWORD}@postgres:5432/${RESTORE_DB}"

# 用目标版本对隔离库执行迁移；失败不影响生产。
docker compose --env-file .env -p rental-hub -f docker-compose.yml run --rm --no-deps \
  -e DATABASE_URL="$RESTORE_DATABASE_URL" api migrate

# 一次性容器加入现有项目网络，但只暴露验收端口，不替换生产 api 容器。
docker compose --env-file .env -p rental-hub -f docker-compose.yml run --rm --no-deps \
  -e DATABASE_URL="$RESTORE_DATABASE_URL" -e API_PORT=3006 -p 13006:3006 api
# 另一终端验证隔离 API 后停止该容器：
curl -fsS http://127.0.0.1:13006/api/health/ready
```

验收必须至少覆盖迁移结果、关键台账/租约/账单查询和一笔可回滚的写入检查。确认备份可用后，才安排停机窗口人工切换：停止写入、备份当前库、将应用的 `DATABASE_URL`/数据库配置指向已验收库并重启，再执行 `smoke.sh`。切换失败时切回原配置和原库；不要删除原库。隔离库与验收容器由运维人员在切换完成后手动清理。

如只需保留恢复库供稍后验收，可记录脚本输出的库名；重复执行脚本会创建另一个新库，不会覆盖上一次结果。

## 9. 日志与排障

```bash
cd /opt/rental-hub
export IMAGE_PREFIX=rental-hub
export IMAGE_TAG=$(cat deploy/.state/current)
docker compose --env-file .env -p rental-hub -f docker-compose.yml ps
docker compose --env-file .env -p rental-hub -f docker-compose.yml logs -f --tail=200 api web
```

| 现象                | 排查                                                             |
| ------------------- | ---------------------------------------------------------------- |
| Gitee Go 任务失败   | 看阶段日志；确认 Agent 在线、主机组已关联仓库                    |
| `ci.sh` 失败        | 服务器 Node/pnpm 版本、`git fetch` 权限、依赖安装                |
| `build.sh` 失败     | Docker/磁盘/内存；先手动执行一次看完整日志                       |
| 构建长时间无输出    | 基础镜像 / npm 源网络不通（api 镜像不使用 apk 源）               |
| 镜像不存在          | 先 `./deploy/build.sh`，或检查 `IMAGE_PREFIX` 是否与 `.env` 一致 |
| 新版本 healthy 失败 | `deploy.sh` 会自动回滚；查容器日志与 `deploy/.state`             |
| 页面 502            | api 未 healthy 或 Nginx 解析不到 api；检查 `docker compose ps`   |
| 首次访问 503        | 未完成初始化向导，属预期                                         |
| 磁盘增长            | 清理旧备份/旧镜像；日志已限制 10m × 3                            |

## 10. 迁移约定

- schema 变更一律走迁移：`pnpm db:generate src/database/migrations/<Name>`。
- 发布顺序：备份 → 迁移 → 切换 api → 切换 web。
- expand / contract：
  - 本次只加表、加可空列、加索引；
  - 删列、改类型、加非空约束拆到下一次发布；
  - 保证新旧代码都能兼容当前 schema，才能安全回滚。
- 工单合并迁移保留旧表并双向同步发布期间的写入；回滚镜像无需撤销迁移。等旧镜像退出回滚范围后，再单独移除同步触发器与旧表。

## 11. 已知取舍

- 构建和运行在同一台服务器，发布时会有 CPU/内存竞争；机器较小建议加 swap 或拆分构建机。
- 单机单实例，发布有短暂中断，没有做蓝绿/多副本。
- 本地镜像不推 registry，换机器/重装服务器需要重新构建。
- api 镜像不含 tini，PID 1 由 compose 的 `init: true` 提供；直接 `docker run` 调试时需加 `--init`。
- Gitee Go 人工阶段替代 GitHub Environments，审批记录在 Gitee 流水线中。
- 当前流水线未包含 CodeQL/gitleaks；需要时在 Gitee 侧接入代码扫描/依赖审计。
