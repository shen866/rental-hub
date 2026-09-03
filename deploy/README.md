# 部署运维手册

面向生产服务器的发布、回滚与备份操作说明。自动化流程由 GitHub Actions 调用本目录脚本完成，
以下内容主要用于**首次初始化**与**故障人工介入**。

## 目录说明

| 文件                     | 用途                                                              |
| ------------------------ | ----------------------------------------------------------------- |
| `deploy.sh`              | 发布主流程：备份 → 拉镜像 → 迁移 → 更新容器 → 探活 → 失败自动回滚 |
| `rollback.sh`            | 回滚到指定镜像 tag（或 `previous`）                               |
| `backup.sh`              | 数据库备份，超出保留份数自动清理                                  |
| `healthcheck.sh`         | 轮询就绪探针直到成功或超时                                        |
| `common.sh`              | 公共函数与路径约定（被其他脚本 source）                           |
| `env.production.example` | 服务器 `.env` 模板                                                |

---

## 一、首次部署（服务器初始化）

### 1. 准备环境

服务器需安装 Docker 与 Docker Compose 插件：

```bash
docker --version
docker compose version
```

### 2. 放置项目

```bash
# 代码目录（CI 不会推送代码，仅在首次初始化时拉取一次）
git clone https://github.com/shen866/rental-hub.git /opt/rental-hub
cd /opt/rental-hub
```

### 3. 配置环境变量

```bash
cp deploy/env.production.example .env
vim .env
```

**必须修改**：

| 变量           | 说明                                                      |
| -------------- | --------------------------------------------------------- |
| `JWT_SECRET`   | `openssl rand -hex 32` 生成                               |
| `DB_PASSWORD`  | 数据库强密码                                              |
| `CORS_ORIGINS` | 实际访问域名；与前端同域反向代理时可留 `http://localhost` |
| `SETUP_TOKEN`  | 公网部署必填，防止他人抢注管理员                          |

### 4. 配置 SSH 免密（供 CI 使用）

在服务器上为 CI 创建专用密钥，公钥加入 `~/.ssh/authorized_keys`。
私钥存入 GitHub Secrets（`SSH_PRIVATE_KEY`），建议限制该密钥仅能执行部署命令。

### 5. 首次启动

```bash
# 方式一：使用已有镜像（推荐，与 CI 一致）
export IMAGE_TAG=latest
docker compose pull
docker compose run --rm migrate          # 建表
docker compose up -d                     # 启动服务

# 方式二：服务器本地构建（无镜像仓库时）
docker compose build
docker compose run --rm migrate
docker compose up -d
```

首次访问 Web 会进入初始化向导，创建组织与首个管理员。

> `SETUP_TOKEN` 若已配置，向导需提交该令牌。

---

## 二、日常发布（自动）

推送到 `main` 分支后：

1. `CI` 流水线执行质量门禁并构建、推送镜像（tag：`sha-<7位>` 与 `latest`）
2. `CI` 成功后自动触发 `CD` 流水线
3. `CD` 通过 SSH 在服务器执行 `deploy/deploy.sh sha-<7位> <完整sha>`

无需人工操作。发布结果可在 Actions 的部署摘要中查看。

### 手工触发

在 GitHub Actions → `CD` → **Run workflow**：

- `deploy`：部署指定 `image_tag`（留空用 `latest`）
- `rollback`：回滚到指定 `image_tag`

---

## 三、回滚

### 应用版本回滚（schema 兼容时）

```bash
./deploy/rollback.sh sha-1a2b3c4     # 回滚到指定版本
./deploy/rollback.sh previous        # 回滚到上一次成功发布的版本
```

脚本会重新拉起旧镜像并探活。**数据库 schema 不会自动回退**。

### 含破坏性 schema 变更的回滚

若本次发布包含删表、删列、改列类型等不可逆变更，直接回滚镜像会导致旧版本无法正常工作。
恢复步骤：

```bash
# 1. 停止服务，避免恢复过程中写入
docker compose stop api web

# 2. 从发布前的备份恢复（deploy.sh 每次发布前自动生成 predeploy-*.sql.gz）
gunzip -c backups/predeploy-20260903-120000.sql.gz | \
  docker compose exec -T postgres psql -U postgres -d rental_hub

# 3. 回滚镜像
./deploy/rollback.sh sha-<上一个版本>

# 4. 启动服务并探活
docker compose up -d
./deploy/healthcheck.sh
```

> 恢复备份会丢失发布之后产生的新数据。若需保留，请先人工导出增量数据再恢复。

---

## 四、备份

```bash
./deploy/backup.sh manual             # 手动备份一次
ls -lh backups/                       # 查看备份
```

- 备份文件命名：`<前缀>-<YYYYmmdd-HHMMSS>.sql.gz`
- 发布流程自动产生 `predeploy-*` 备份
- 默认保留最近 14 份（`MAX_BACKUPS` 可调）

**异地备份**：`backups/` 与数据库在同一台机器上，磁盘故障会同时丢失。
建议配置 cron 定期同步到对象存储：

```cron
0 3 * * * cd /opt/rental-hub && ./deploy/backup.sh daily && \
  rsync -a backups/ user@backup-host:/backups/rental-hub/
```

---

## 五、常用运维命令

```bash
docker compose ps                     # 查看服务状态与健康状态
docker compose logs -f api            # 查看 API 日志
curl -fsS http://127.0.0.1:3006/api/health        # 存活探针
curl -fsS http://127.0.0.1:3006/api/health/ready  # 就绪探针（含数据库连通性）
docker compose exec -T postgres psql -U postgres -d rental_hub   # 进入数据库
```

### 环境变量调优

| 变量              | 默认值      | 说明                               |
| ----------------- | ----------- | ---------------------------------- |
| `BACKUP_DIR`      | `./backups` | 备份目录                           |
| `MAX_BACKUPS`     | `14`        | 备份保留份数                       |
| `HEALTH_TIMEOUT`  | `120`       | 探活超时秒数，慢启动环境可适当调大 |
| `HEALTH_INTERVAL` | `5`         | 探活轮询间隔秒数                   |

---

## 六、故障排查

| 现象                         | 排查方向                                                         |
| ---------------------------- | ---------------------------------------------------------------- |
| 发布卡在「执行数据库迁移」   | 查看迁移日志；确认数据库连接正常；检查是否有未提交的迁移文件冲突 |
| 探活超时                     | `docker compose logs api` 看启动错误；`HEALTH_TIMEOUT` 是否过小  |
| 自动回滚后仍不可用           | 可能含破坏性 schema 变更，需按上一节恢复数据                     |
| `/api/health/ready` 返回 503 | 数据库不可达；检查 postgres 容器与 `DATABASE_URL`                |
| 镜像拉取失败                 | 检查 `REGISTRY`、`IMAGE_TAG` 与服务器到 GHCR 的网络连通性        |
