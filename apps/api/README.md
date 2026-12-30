# 后端开发说明

NestJS 11、TypeORM、PostgreSQL 16。先按[本地开发指南](../../docs/development.md)准备数据库和受限账号。以下命令在仓库根目录执行。开发与评审遵循[后端工程规则](AGENTS.md)。

## 代码导航

| 目录                                                               | 内容                                                                                                                  |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| [src/modules](src/modules)                                         | 各业务模块的控制器、服务、DTO 和实体。简单服务就近放置，多服务模块沿用 `services/`，按需划分 Data、写入和生命周期模块 |
| [src/common](src/common)                                           | 装饰器、基础 DTO、过滤器、守卫、拦截器和通用工具                                                                      |
| [src/shared](src/shared)                                           | 数据库模块、数值转换器、计费周期、分段费率和出账重试                                                                  |
| [src/config](src/config)                                           | 应用配置、数据库配置与启动校验                                                                                        |
| [src/database](src/database)                                       | TypeORM 数据源、迁移、公寓授权和离线转换                                                                              |
| [src/health](src/health) 与 [src/daily-billing](src/daily-billing) | 健康检查与每日出账任务                                                                                                |
| [test](test) 与 [scripts](scripts)                                 | PostgreSQL 集成和 HTTP 测试、容器启动脚本                                                                             |

跨域读取示例见[工单](src/modules/work-orders/work-orders.service.ts)使用的[成员查询](src/modules/identity/member-query.service.ts)和[物业查询](src/modules/apartments/property-query.service.ts)。[工作台租约查询](src/modules/workspace/workspace-leases.service.ts)按每栋公寓的授权组合租约和押金数据。[台账导出](src/modules/imports/exporters/system-data-export.ts)将同一事务的 `EntityManager` 传给各领域查询，按租约 ID 关联本次导出的费用和押金。

## 从路由到响应

[应用配置](src/app.setup.ts) 为业务路由添加 `/api/v1`。运营端控制器声明 `staff/<资源>`，最终路径为 `/api/v1/staff/<资源>`。健康探针 `/api/health` 和 `/api/health/ready` 不带版本号。

1. Controller 声明 `@ApiTags` 和 `@Controller`。方法标明 HTTP 动词、路径、访问策略、OpenAPI 操作与响应。静态子路径排在可能匹配它的动态路径前。
2. [应用模块](src/app.module.ts) 注册初始化守卫和限流守卫，默认限流为 60 秒内 120 次。[鉴权模块](src/modules/auth/auth.module.ts) 注册下表中的身份和权限守卫。
3. 参数用 `Param`、`Query`、`Body` 绑定。UUID 路径参数用 `ParseUUIDPipe`，列表参数用查询 DTO。全局 `ValidationPipe` 启用 `whitelist` 和 `transform`，通过 `@CurrentUser()` 获取当前用户。
4. 成功结果由 [TransformInterceptor](src/common/interceptors/transform.interceptor.ts) 包装为 `{ data }`。[HttpExceptionFilter](src/common/filters/http-exception.filter.ts) 返回 `{ statusCode, message, ...extra }`，具体异常可携带额外字段。

| 非公开请求的守卫                                              | 检查内容                                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [JwtAuthGuard](src/common/guards/jwt-auth.guard.ts)           | 验证身份凭据                                                                                       |
| [SessionScopeGuard](src/common/guards/session-scope.guard.ts) | 校验[会话范围](src/common/decorators/session-scope.decorator.ts)和会话有效性，按范围建立授权上下文 |
| [PermissionsGuard](src/common/guards/permissions.guard.ts)    | 使用当前范围的权限检查访问策略。`RequirePermissions` 要求全部满足，`RequireAny` 要求至少满足一项   |

## 数据库时间

API 和迁移工具共用[连接时区设置](src/shared/database/postgres-time.ts)。数据库会话使用 UTC。既有 `timestamp without time zone` 列保存 UTC 时间点，写入使用数据库时钟，范围查询传入 UTC 边界。新增事件时间使用 `timestamptz`。客户端按上海时间展示事件。合同起止日、账期等 `date` 值保留原日历日，不做时区换算。

## 配置与运行模式

配置模板见[.env.example](../../.env.example)。[启动入口](src/main.ts) 启用 Helmet，按 `CORS_ORIGINS` 配置跨域访问。非生产环境提供 [Swagger UI](http://localhost:3006/api/api-docs) 和 `/api/api-docs-json`。

- [环境校验](src/config/env.validation.ts) 使用 Zod。`API_PORT` 默认 3006，`JWT_EXPIRES_IN` 默认 `30d`，`BCRYPT_SALT_ROUNDS` 默认 10。`TRUST_PROXY` 默认 0，生产允许 0 至 10 跳。
- 生产必须配置 `JWT_SECRET`、`SETUP_TOKEN` 和 `postgresql://` 格式的 `DATABASE_URL`。两项密钥、连接密码及另行提供的 `DB_PASSWORD` 均须至少 32 个字符，含至少 8 种不同字符，不能使用开发默认密钥。Compose 连接还须与迁移和备份目标库一致。
- 所有环境的 `DB_SYNCHRONIZE` 只接受未设置或 `false`。用户密码由 bcryptjs 散列，[新密码规则](src/common/decorators/strong-password.decorator.ts)要求 8–72 位且包含字母和数字。
- 停机时[业务拦截器](src/common/interceptors/business.interceptor.ts)拒绝新进入处理链的请求，等待已进入的控制器和同步审计完成，再由 TypeORM 关闭连接池。客户端断开不代表服务端事务已完成，运维强制终止进程会中断这段等待。
- 本地启动脚本会为 API 进程切换到受限连接。生产由一次性 `bootstrap` 容器完成迁移和公寓授权，常驻 `serve` 使用受限连接。部署和离线恢复见[运维手册](../../deploy/README.md)。

## 迁移和接口契约

[数据源](src/database/data-source.ts) 加载[迁移文件](src/database/migrations/)。空库从 `InitialRentalSchema1795478400000` 开始，已有库仅执行待应用迁移。每条迁移独立使用事务。执行前核对 `DATABASE_URL` 指向的目标。

| 目的                                       | 根目录命令                                              |
| ------------------------------------------ | ------------------------------------------------------- |
| 查看迁移状态                               | `pnpm db:show`                                          |
| 生成迁移草稿并人工审查 SQL                 | `pnpm db:generate src/database/migrations/ChangeName`   |
| 应用待执行迁移                             | `pnpm db:migrate`                                       |
| 在可丢弃的开发副本验证最近一次迁移的回退   | 先检查该迁移的 `down` 和数据影响，再用 `pnpm db:revert` |
| 单独构建后端并导出 [OpenAPI](openapi.json) | `pnpm --filter @rental-hub/api generate:openapi`        |

接口变更按[完整契约工作流](../../AGENTS.md#api-契约工作流重要)生成客户端并校验，单独导出只更新 OpenAPI 文件。

## 预订重放

迁移 `0029` 为预订增加内部字段 `sourceVisitId`，记录创建时的来源带看编号。带定金和无定金预订重试时均核对该编号，变更、补传或省略原编号会返回 409。历史记录按无来源处理，不根据联系人或房号猜测关联。该字段不出现在接口响应中。

## 台账月度汇总与核对

各业务域通过模块入口提供报表查询和固定 SQL 片段。[台账查询](src/modules/ledger/ledger-queries.ts)组合各来源，查询参数由调用方统一绑定。经营流水按发生时间、方向、金额、来源和流水编号排序，分页与导出共用同一查询。

迁移 `0028` 在事务内锁定费用、费用明细、付款三张表并回填汇总。迁移和重建都会阻塞这三张表的写入。发布前应在独立恢复副本测量锁定时间、确认备份可恢复，并安排维护窗口。迁移后按原流程执行公寓授权。常驻角色对两张派生表只有当前公寓的读取权限，不能自行重建。

- 明细按账期起始月、应付进度按到期月、实付按上海发生月累加。增删改由语句级触发器在同一事务内处理，跨月改期先扣旧值再加新值。原单、明细和流水仍是对账依据。
- `ledger_expense_months` 是中间值。经营费用读取时按 `ledger_expense_exclusions` 和软删拿房合同去重扣除无效明细，经营实付另扣押金。禁止把原始汇总直接用作报表。批量导入不能跳过触发器或用 `TRUNCATE` 清空单张来源表。
- 在仓库根目录，用可读取全部公寓数据的维护连接运行 `psql -X -v ON_ERROR_STOP=1 -f apps/api/scripts/check-expense-months.sql`。先确认连接目标。返回零行表示汇总和排除清单与本次原表快照一致，退出码只表示 SQL 执行状态。受限连接看不到其他公寓，不能用于全库验收。
- 发现差异时先保留证据，在恢复副本查明原因。需要重建时由表所有者在同一个 psql 会话内依次执行 `BEGIN;`、`SELECT public.rebuild_expense_months();` 和 `\i apps/api/scripts/check-expense-months.sql`，仅在核对无差异后执行 `COMMIT;`，否则执行 `ROLLBACK;`。重建只替换派生数据。

## 定向验证

先按[测试环境说明](../../docs/development.md#测试环境)选择测试层和数据库。下列示例只运行指定文件，必要时追加 `-t '用例名'`。

```sh
pnpm --filter @rental-hub/api exec jest --runTestsByPath src/config/env.validation.spec.ts
pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runTestsByPath test/payment-refund.integration-spec.ts
pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runTestsByPath test/lease-charges.e2e-spec.ts
```

[API 脚本](package.json) 中的 `test`、`test:integration` 和 `test:e2e` 分别运行单测、数据库集成和 HTTP 测试。架构规则测试在根目录运行 `pnpm test:architecture`。全量和专项验证遵循[仓库测试规则](../../AGENTS.md#agent-本地测试运行规则)。
