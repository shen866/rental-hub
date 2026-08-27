# ADR-003：API 版本化与多客户端契约共享

- **状态**：Accepted（2026-08-27）
- **关联**：ADR-004（tenant 域端点鉴权）

## Context

系统将出现多个客户端：运营 Web（现状）、租客小程序（Phase 1）、可能的管家移动端。当前 API 无版本前缀（全局 `/api`），若契约演进（字段改名、语义变化）会同时破坏所有客户端；租客端与运营端若共用同一套端点，鉴权与数据范围会纠缠不清。

## Decision

1. **引入版本命名空间**：业务端点统一挂到 `/api/v1/...`；`/api` 前缀保留用于健康检查等基础设施（或整体迁移后废弃）；
2. **契约先行不变**：OpenAPI 仍为唯一契约源，`packages/api-client` 继续为 Web 生成客户端；小程序侧新增独立的 `tenant-api-client`（同一契约的不同 consumer 视图），同样由 OpenAPI 生成；
3. **端点按身份域分组**：`/api/v1/staff/...`（运营端，走现有 RBAC）与 `/api/v1/tenant/...`（租客端，走 tenant JWT，见 ADR-004），物理上同一进程、逻辑上两套鉴权；
4. **兼容策略**：破坏性变更必须升 `/api/v2` 而非原地修改；非破坏性变更（新增字段/端点）可直接在 v1 演进。

## Consequences

- 更容易：小程序与 Web 并行演进互不干扰；契约检查 CI 继续生效；未来第三方开放平台可直接暴露版本化 API。
- 更困难：路由分组需要重构现有 controller 前缀；双客户端意味着双份契约消费与回归测试。
- 回退路径：版本前缀是纯路由层变更，无数据影响；v1 契约在迁移期间保持稳定即可随时回退。

## 落地实现（2026-08-27，Phase 0 已完成）

- **全局前缀**：`app.setGlobalPrefix('api/v1')`（`app.setup.ts`，main.ts 与 e2e 共用）；身份域分组由 controller 自带前缀实现——全部 21 个 controller 统一加 `staff/`（如 `@Controller('staff/bills')` → `/api/v1/staff/bills`），租客端 `tenant/` 前缀于 Phase 1 随 ADR-004 落地。
- **基础设施保留 `/api`**：Swagger UI 挂 `/api/api-docs`、契约 JSON 挂 `/api/api-docs-json`（`SwaggerModule.setup` 默认不叠加全局前缀，路径显式写死）；健康检查端点由可观测性任务（ADR-006）按此约定补充。
- **契约同步**：`generate:openapi` 重新生成契约（64 个路径全部迁入 `/api/v1/staff/`），orval 自动重生成 `@rental-hub/api-client`，Web 端调用零手改。
- **手写路径收口**：`custom-instance.ts` 401 判断改为 `/api/v1/staff/auth/`；`OrganizationPage.tsx` 的 9 处 `apiFetch` 直调路径同步迁移（该页未走生成客户端，属例外手写）。
- **一次性切换，无兼容层**：单租户内部系统、无外部 API 消费者，旧 `/api/...` 前缀直接废弃（实测 404）；v1 即为稳定契约起点，后续破坏性变更升 v2。
- **验证**：API tsc ✓；单测 29 suites / 253 tests ✓；e2e 7 suites / 56 tests ✓（全部走新前缀）；Web build ✓；运行时实测 Swagger/契约/新旧前缀行为符合预期。
