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
- [ ] 已生成迁移文件：`pnpm --filter @rental-hub/api migration:generate src/database/migrations/<Name>`
- [ ] 迁移**向后兼容**（仅新增表 / 新增可空列，未删列、未改类型、未收紧约束）

> 破坏性 schema 变更（删表、删列、改类型、加非空约束）无法随镜像回滚自动回退。
> 必须拆成两次发布：先发布兼容版本并上线，待稳定后再发布清理版本。
> 详见 `docs/CICD体系设计.md` 的「数据库变更与回滚」一节。

## 接口变更

- [ ] 无接口变更
- [ ] 已重新生成并提交 OpenAPI 与前端客户端：`pnpm codegen`

> `apps/api/openapi.json` 与 `packages/api-client/src/index.ts` 必须与代码一致，
> CI 会重新生成并比对，不一致即失败。

## 验证

- [ ] `pnpm lint:ci` 通过
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm test` 通过（含 e2e：`pnpm --filter @rental-hub/api test:e2e`）
- [ ] 浏览器已验证关键路径

## 回滚方案

<!-- 上线后出问题怎么恢复？是否需要数据修复？含迁移的变更请特别说明 -->
