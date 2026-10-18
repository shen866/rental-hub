## 变更说明

<!-- 一句话说明这次改了什么、为什么改 -->

## 变更类型

- [ ] 功能新增
- [ ] 缺陷修复
- [ ] 重构 / 技术优化
- [ ] 依赖升级
- [ ] 文档 / CI 配置

## 数据库变更

- [ ] 无 schema 变更
- [ ] 已生成迁移文件：`pnpm db:generate src/database/migrations/<Name>`
- [ ] 迁移**向后兼容**（仅新增表 / 新增可空列，未删列、未改类型、未收紧约束）

> 破坏性 schema 变更（删表、删列、改类型、加非空约束）无法随镜像回滚自动回退。
> 必须拆成两次发布：先发布兼容版本并上线，待稳定后再发布清理版本。

## 接口变更

- [ ] 无接口变更
- [ ] 已重新生成并提交 OpenAPI 与前端客户端：`pnpm codegen`

> `apps/api/openapi.json` 与 `packages/api-client/src/index.ts` 必须与代码一致，随接口一起提交，PR 审核时检查。

## 部署影响

- [ ] 无额外部署步骤（合并后 Gitee Go 校验/构建，staging 自动，production 在流水线手动执行）
- [ ] 需要新增/修改环境变量（已在 PR 说明并在服务器配置）
- [ ] 需要手动执行运维操作（如数据修复、缓存刷新），已写明命令

> 正常发布不需要登录服务器。Gitee Go 在服务器本地构建 `sha-xxxxxxx` 镜像并执行
> `deploy/deploy.sh`（备份 → 迁移 → 切换 → 健康门禁 → 失败自动回滚）。

## 验证

- [ ] `pnpm lint:ci` 通过
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm test` 通过
- [ ] 涉及后端行为时，已运行对应 e2e（`pnpm --filter @rental-hub/api test:e2e`）
- [ ] 浏览器已验证关键路径

## 回滚方案

<!-- 上线后出问题怎么恢复？是否需要数据修复？含迁移的变更请特别说明 -->

- [ ] 可直接用 `./deploy/deploy.sh --env production --rollback` 回滚（迁移为 expand-only）
- [ ] 需要额外数据修复 / 从预发布备份恢复（已说明步骤）
