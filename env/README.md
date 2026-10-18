# 环境变量与密钥

生产/测试环境的配置有两种方式，`deploy/deploy.sh` 都支持：

| 方式                         | 文件                                       | 适用                         |
| ---------------------------- | ------------------------------------------ | ---------------------------- |
| 明文 `.env`（服务器上 0600） | `.env` / `.env.staging`                    | 单人维护、先跑通             |
| SOPS + age（推荐）           | `env/prod.enc.env` / `env/staging.enc.env` | 需要版本化、可审计、多人协作 |

## SOPS 初始化

1. 安装工具：`brew install sops age`（服务器：发行版包管理器安装 `sops`、`age`）。
2. 生成密钥：

   ```bash
   mkdir -p ~/.config/sops/age
   age-keygen -o ~/.config/sops/age/keys.txt
   # 输出里的 public key 填到根目录 .sops.yaml
   ```

3. 把 `.sops.yaml` 里的 `age1REPLACE_WITH_YOUR_PUBLIC_KEY` 替换为公钥。
4. 从 `.env.example` 准备内容并加密：

   ```bash
   cp .env.example /tmp/prod.env
   # 修改 JWT_SECRET、DB_PASSWORD、WEB_HTTP_PORT、IMAGE_PREFIX 等
   PUBLIC_KEY="$(age-keygen -y ~/.config/sops/age/keys.txt)"
   sops --encrypt --input-type dotenv --output-type dotenv --age "$PUBLIC_KEY" \
     /tmp/prod.env > env/prod.enc.env
   rm /tmp/prod.env
   ```

5. 服务器放置私钥（仅 root/deploy 可读）：

   ```bash
   sudo install -m 600 -o deploy -g deploy \
     ~/.config/sops/age/keys.txt /etc/rental-hub/age.key
   # deploy.sh 默认读取 /etc/rental-hub/age.key，也可用 SOPS_AGE_KEY_FILE 覆盖
   ```

6. `deploy.sh` 检测到 `env/prod.enc.env`（production）或 `env/staging.enc.env` 后，
   会解密到 `deploy/.state/<env>.env`（0600），`docker compose --env-file` 使用该文件；
   明文不会落回仓库目录。

## 必须包含的变量

`env/*.enc.env` 需要覆盖 `docker-compose.yml` 与部署脚本用到的全部变量：

- 应用：`JWT_SECRET`、`JWT_EXPIRES_IN`、`BCRYPT_SALT_ROUNDS`、`CORS_ORIGINS`、`SETUP_TOKEN`
- 数据库：`DB_USER`、`DB_PASSWORD`、`DB_NAME`
- 部署：`WEB_HTTP_PORT`、`BACKUP_DIR`、`IMAGE_PREFIX`（本地构建填 `rental-hub`）
- 可选：`AGE_RECIPIENT`（备份加密）

`IMAGE_TAG` 由 `build.sh` / `release.sh` 注入，不要写进环境文件。

## 轮换

- `JWT_SECRET` 轮换会使现有登录态全部失效，安排在低峰期。
- 数据库密码变更后同步更新 `.env` / SOPS 文件，并重启 api。
- 私钥泄露立即 `age-keygen` 重新生成密钥并重新加密全部环境文件。
