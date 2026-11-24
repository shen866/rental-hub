# 后端（apps/api）规范

NestJS 11 + TypeORM + PostgreSQL 16。修改本目录代码前必读本文档；monorepo 通用规范见根目录 `AGENTS.md`。

## 内部结构

```
apps/api/
├── src/
│   ├── modules/        # 业务域模块：apartments / auth / bills / checkouts / events /
│   │                   # expenses / identity / imports / investments（投资测算）/ landlords /
│   │                   # leases / ledger / master-leases / setup / tenants /
│   │                   # reminders / work-orders / audit
│   │                   # 每个域内可拆 Data（只读查询）/ 写入 / 生命周期模块
│   ├── common/         # decorators / dto / filters / guards / interceptors / utils
│   ├── config/         # app.config / database.config / env.validation（zod 校验）
│   ├── shared/         # database（TypeORM DatabaseModule、decimal transformer）、
│   │                   # 跨域共享词汇（如 rent-settlement-mode）
│   ├── database/       # data-source.ts + migrations（TypeORM 迁移）
│   └── health/         # 健康检查
├── test/               # e2e 测试（*.e2e-spec.ts，连真实 PostgreSQL）
├── scripts/            # docker-entrypoint.sh 等
└── openapi.json        # 由 generate:openapi 脚本导出，是前端 codegen 的输入
```

## 架构边界（`boundaries/dependencies`，error 级）

`src/modules/*` 下的每个目录是一个域，域之间禁止直接 import 对方的内部「行为层」实现（服务 / 控制器 / DTO / 工具函数）。分层约定：

- **数据层共享**：实体属共享数据层——TypeORM 关系图是全局的，实体文件归域所有（表结构归口），跨域 import `entities/**` 合法。
- **行为层跨域**只允许经四条通道：
  1. `events` 域的领域事件（跨域写联动）；
  2. 对方的 `*.module.ts` 模块类（仅限其 exports）；
  3. 对方的 `index.ts` 门面 barrel（仅导出服务/类型/纯函数，**严禁导出模块类**，避免 ESM 循环加载）；
  4. `identity/permissions.constants.ts` 共享权限常量。
- 跨域只读查询经对方的 Data 模块（如 `lease-data.module.ts`、`master-lease-data.module.ts`，本质是上述第 2 条通道的特例）。Data 模块只提供查询，不导出写入服务。
- 跨域写入必须经归属域的写入模块：租客押金 `LeaseDepositModule`、租约状态 `LeaseLifecycleModule`、房东押金 `MasterLeaseDepositModule`、拿房合同状态 `MasterLeaseLifecycleModule`。
- 规则已是 error 级（ESLint `boundaries/dependencies`，见根目录 `eslint.config.mjs`），新增跨域依赖必须走上述通道，CI 会直接拦截。
- 实体读取共享不等于可以跨域写入：`domain-writes/no-cross-domain-writes` 会拦截直接 Repository 写入。跨域变更必须调用数据归属域的公开服务；`eslint.config.mjs` 的 `allowFiles` 仅是存量豁免（当前只剩历史迁移导入），随重构逐文件移除，禁止新增条目。
- 必须在请求数据库事务内完成的跨域变更使用同步公开服务；Outbox 事件只用于允许稍后处理的审计、通知、报表等下游。异步消费者必须等待处理完成、向 dispatcher 传递异常，并保证重复投递不会重复产生业务结果。

## 数据归属与唯一写入口

| 数据               | 归属模块       | 写入入口                                                                                      |
| ------------------ | -------------- | --------------------------------------------------------------------------------------------- |
| 房间档案与状态     | apartments     | `RoomLifecycleService`（签约/激活/退租/作废/拿房终止/导入/人工编辑）                          |
| 账单、抄表、收款   | bills          | `BillingEngineService` / `SettlementBillService` / `MeterReadingsService` / `PaymentsService` |
| 租约状态、租约费用 | leases         | `LeaseLifecycleService` / `LeasesService`                                                     |
| 租客押金与押金流水 | leases         | `DepositService`（`LeaseDepositModule`）                                                      |
| 验收单、结算单     | checkouts      | `LeaseCheckoutService` / `CheckoutVoidService` / `LandlordCheckoutService`                    |
| 拿房合同状态       | master-leases  | `MasterLeaseLifecycleService`（`MasterLeaseLifecycleModule`）                                 |
| 房东押金与押金流水 | master-leases  | `LandlordDepositService`（`MasterLeaseDepositModule`）                                        |
| 应付、付款         | expenses       | `ExpenseEngineService` / `ExpensePaymentsService` / `MasterLeaseExpenseSettlementService`     |
| 工单与支出关联     | work-orders    | `WorkOrdersService`（执行完成事务内调用 expenses 公开服务）                                   |
| 期初应收/应付      | bills/expenses | `BillingEngineService.createOpeningReceivable` / `ManualExpensesService.createOpeningPayable` |
| 领域事件           | events         | `OutboxPublisher`（与业务变更同事务写入）                                                     |

跨域写服务必须接收调用方 `EntityManager` 并留在同一事务；不得在子服务内擅自开启新事务。历史迁移导入仍是存量多域直写豁免，新增导入逻辑优先复用上述写入服务。

## 账单与账期模型

- 多步出账事务应让读者从入口按顺序看出锁定对象、生成账单和推进游标的步骤。仅依赖输入的日期与金额计算可提取为纯函数；负责写入的步骤显式接收事务使用的 `EntityManager`。
- `Bill` 是单项费用实例（租金、水费、电费、管理费、押金各自开单），不再存在 `BillItem` 或 `bill_items`。金额、费用周期和金额确认状态均在账单上。
- 已结清账单首次结清时写入 `amountLockedAt`，退款/冲正后也不解除金额锁定；普通调整和水电重算均不得覆盖原额。补收、减免、退款通过 `adjustsBillId` 关联的独立差额单（`adjustmentType`）处理，差额单金额同样不可覆盖；负差额单登记实际退付后结清。退租按原单及有效差额单的周期合计折算租金。
- `PaymentAllocation.billId` 直接核销费用应收；一笔实收可核销多项费用，多付保留为未分配余额。单项收款不重新分摊其他费用的历史已收。
- 账期按交租日（`dueDate`，缺失时回落 `billingCycleStart`）所在自然月汇总，同一租约同月只有一个账期，按年份区分，名称为「一月账期」至「十二月账期」。
- `billingCycleStart` 是计费周期起点，不用于账期命名；`periodStart / periodEnd` 是该费用实际覆盖区间。账期仅查询派生，没有单号、持久状态或收款入口。
- 水电未抄表只挂起对应费用，不阻塞租金、服务费出账或游标推进；补读数每次只操作对应费用的表计。
- 退租逐项生成正负费用单，`settlementOffsetAmount` 保存组内非现金抵扣（合计为零），现金流水仅记录净收付。`Checkout.settlementBillIds` 关联本次全部费用单。
- 首次安装使用 `InitialRentalSchema1795478400000` 建表并写入初始化设置和费用字典，后续变更追加迁移。

## 同步流程与后台任务

- **请求内同步完成**：租客签约即生效并占用房间（收款独立在账单处理）、现场结清后退租、收款/退款/冲正、普通拿房终止、房间状态变更。请求结束即返回最终状态。租客合同最多提前 7 天录入，原房续约保留合同编号；未约定到期退房时转为不定期续约。对外状态为已生效、续约中、待退房、已解约和已交割；原始签约到期日不可覆盖，退房责任按原约及后续固定期最晚承诺日判断。挂账退租已移除。
- **交割退出管理**：运营端结束管理使用拿房合同交割接口。确认时冻结逐户账期、押金余额及未分配实收，保留实际房态，在住租约标记已交割，停止系统应收和应付出账。档案由接手房东、经办人及确认时间关联。
- **后台任务**：强制清退。接口返回 202 + `taskId`，任务/步骤表记录进度；只有 `FAILED` 任务可重试，重试沿用原请求并跳过已成功步骤；应用启动时把中断的 `RUNNING` 任务恢复为 `PENDING` 继续执行；关闭时停止领取新任务并等待在途任务完成。
- 拿房合同只保留 `ACTIVE / EXPIRED / TERMINATED` 三种状态；录入即生效，到期后新签合同，已移除草稿、激活、作废和独立续租接口。强制清退通过 `isTerminating` 单独锁定操作：禁止新合同、自动到期和日常出账，失败后通过任务入口重试。公寓使用权随拿房合同变化，不再存在交付动作。

## 运行时架构要点

- 全局前缀 `api/v1`（ADR-003）：业务端点为 `/api/v1/staff/<域>/...`（运营端 controller 自带 `staff/` 前缀）；`/api/health`、`/api/health/ready`、Swagger（`/api/api-docs`）属基础设施，不带版本号（`app.setup.ts`）。
- 成功响应由 `TransformInterceptor` 统一包装为 `{ data: ... }`；错误由 `HttpExceptionFilter` 统一为 `{ statusCode, message }`。
- 全局守卫：`SystemReadyGuard`（未初始化时拦截）、`ThrottlerGuard`（60s/120 次）；鉴权用 `JwtAuthGuard` + `PermissionsGuard`，装饰器：`@Public()`、`@Authenticated()`、`@RequirePermissions(...)`、`@RequireAny(...)`、`@CurrentUser()`。非公开路由未显式声明访问策略时默认拒绝。
- 全局 `ValidationPipe({ whitelist: true, transform: true })`；启动时用 zod 校验环境变量（`config/env.validation.ts`）。
- 安全中间件：helmet；CORS 由 `CORS_ORIGINS` 控制；密码用 bcryptjs 散列。
- `@nestjs/schedule` 定时任务分属各域，按顺序执行：`LeaseLifecycleJob` 00:00 租约到期分流 → `MasterLeaseExpiryJob` 00:01 拿房合同到期 → `BillingDueJob` 00:05 发布应收/应付出账事件；`BillingDueJob` 启动时补跑一次，进程内合并并发触发并在关闭时等待在途任务。已删除独立 `scheduling` 模块。
- 生产入口提供 `serve` 和 `migrate` 两个命令；迁移由 `deploy/deploy.sh` 以一次性 `api migrate` 容器在切换镜像前执行，失败则不切换。

## 命令

- 单测：`pnpm --filter @rental-hub/api test`（Jest，`src/**/*.spec.ts`）
- 架构规则测试：`pnpm test:architecture`（Node test，验证自定义 ESLint 边界规则）
- e2e：`pnpm --filter @rental-hub/api test:e2e`（Jest + supertest，**连真实 PostgreSQL**；`maxWorkers: 1`，超时 60s）
- 迁移：根目录 `pnpm db:migrate` / `db:revert` / `db:show` / `db:generate`（底层为 `src/database/data-source.ts`）；schema 变更一律走迁移文件，发布迁移只做 expand
- 导出 OpenAPI 契约：`pnpm --filter @rental-hub/api generate:openapi`（契约工作流见根目录 AGENTS.md）

## 安全注意

- 生产数据库不映射宿主机端口（helmet / 限流 / CORS 默认配置见「运行时架构要点」）。
- 涉及鉴权/权限的改动，需同步检查对应守卫与 e2e 测试。

## 环境变量（后端）

模板见根目录 `.env.example`（环境变量统一放 monorepo 根目录）：

- `API_PORT`（默认 3006）、`JWT_SECRET`（生产至少 32 字符）、`JWT_EXPIRES_IN`、`BCRYPT_SALT_ROUNDS`、`CORS_ORIGINS`、`SETUP_TOKEN`（生产必填且至少 32 字符）、`TRUST_PROXY`（0~10 的受信代理跳数，默认 0）
- `DATABASE_URL`（生产数据库密码至少 32 字符；开发指向 Docker 开发库）、`TEST_DATABASE_URL`（e2e 专用，必须是独立库）、`DB_SYNCHRONIZE`（生产必须 false）
- 生产不挂载 Swagger UI/JSON；新密码统一使用 `@StrongPassword()`（12–72 位，含字母和数字）。
