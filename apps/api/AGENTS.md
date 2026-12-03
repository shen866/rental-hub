# 后端（apps/api）规范

NestJS 11 + TypeORM + PostgreSQL 16。修改本目录代码前必读本文档；monorepo 通用规范见根目录 `AGENTS.md`。

## 内部结构

```
apps/api/
├── src/
│   ├── modules/        # 业务域模块：apartments / auth / bills / checkouts / events /
│   │                   # expenses / identity / imports / landlords /
│   │                   # leases / ledger / master-leases / setup / tenants /
│   │                   # reminders / work-orders / audit
│   │                   # 每个域内可拆 Data（只读查询）/ 写入 / 生命周期模块
│   ├── common/         # decorators / dto / filters / guards / interceptors / utils
│   ├── config/         # app.config / database.config / env.validation（zod 校验）
│   ├── shared/         # database（TypeORM DatabaseModule、decimal transformer）、
│   │                   # 跨域共享词汇（如 rent-settlement-mode）
│   ├── database/       # data-source.ts + migrations（TypeORM 迁移）
│   └── health/         # 健康检查
├── test/               # 数据库集成测试（*.integration-spec.ts）与 HTTP 测试（*.e2e-spec.ts）
├── scripts/            # docker-entrypoint.sh 等
└── openapi.json        # 由 generate:openapi 脚本导出，是前端 codegen 的输入
```

## 常规接口的统一调用结构

| 层         | 声明与执行顺序                                                                                                                                                               | 评审时能直接回答的问题                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Module     | 注册所属实体或依赖模块、controller、providers、确需公开的 exports。                                                                                                          | 哪个域拥有数据，外部从哪个入口调用？             |
| Controller | 类上标注 ApiTags 与 Controller；方法依次声明 HTTP 动词与路径、访问策略、OpenAPI 操作与响应，再绑定 Param、Query、Body 并调用 service。静态子路径放在可能匹配它的动态参数前。 | 哪条路由、谁能调用、传入什么、返回什么？         |
| DTO        | 按操作拆列表查询、创建、更新、读模型。每个外部字段同时明确类型、必填性、转换、校验和契约描述。局部更新区分省略、空值和零。                                                   | 调用者如何表达“保持原值”或“清空”？               |
| 读服务     | 规范化条件 → 构造可见范围与筛选 → 排序分页 → 批量补关联 → 纯函数映射结果。简单单条读取可直接使用 repository。                                                                | 总数与列表是否同范围？是否会逐行查库？           |
| 写服务     | 解析业务输入 → 开启或加入事务（涉及关联写入时）→ 加载并按需锁定 → 校验当前状态与重放 → 调用归属域写入口 → 返回业务结果。                                                     | 哪些写入一起成功？并发、失败、重试时会留下什么？ |

- **文件归属**：在 `src/modules/<域>/` 注册模块与控制器，简单服务就近放置，多服务域沿用 `services/`。输入和响应类型放 `dto/`，实体放 `entities/`。纯计算归所属业务，跨域依赖遵守下节的公开入口规则。
- **路由与响应**：运营端路径在控制器声明 `staff/<资源>`。UUID 路径参数使用 ParseUUIDPipe，列表参数使用查询 DTO。控制器负责 HTTP 映射，业务异常由服务抛出，成功结果交给全局拦截器包装。契约变化后运行 `pnpm codegen` 与 `pnpm codegen:check`。
- **列表查询**：各个 OR 分支均须受可见范围约束。分页按确定顺序返回，主排序值可能相同时追加唯一键。先分页取主记录，再按本页 ID 批量读取关联，映射后保持主记录顺序。复杂连接与聚合使用参数绑定；一对多连接的总数和分页按主记录计算。
- **事务写入**：外层用例持有事务，内部写入使用同一个 EntityManager 的仓储。依赖可变状态的操作在锁定后校验；并发唯一性由数据库约束或相应锁保证。有幂等键的操作在重放时核对业务参数。涉及回滚、并发与重放时用数据库集成测试验证最终状态。

### Controller 与 Service 骨架

以下分别放在域内的 `tenants.controller.ts` 与 `tenants.service.ts`。省略导入、查询表达式和具体写入逻辑。

```ts
@ApiTags('Tenants')
@Controller('staff/tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  // 动词与路径 → 权限 → OpenAPI → 参数绑定 → 服务调用
  @Get()
  @RequirePermissions(PERMISSIONS.LEASE_VIEW)
  @ApiOperation({ summary: '查询租客列表' })
  @ApiOkResponse({ type: PaginatedResponse(TenantListItemDto) })
  list(@Query() query: ListTenantsQueryDto) {
    return this.tenants.list(
      query.keyword,
      query.page,
      query.pageSize,
      query.profileStatus,
    );
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.LEASE_MANAGE)
  @ApiOperation({ summary: '更新租客' })
  @ApiOkResponse({ type: SuccessResponseDto })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
  ) {
    await this.tenants.update(id, dto);
    return { success: true };
  }
}
```

```ts
@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant) private readonly tenants: Repository<Tenant>,
    private readonly leases: LeaseQueryService,
  ) {}

  /** 分页读取可见租客，并补齐本页记录的在住房间。 */
  async list(
    keyword?: string,
    page?: number,
    pageSize?: number,
    profileStatus?: TenantProfileStatus,
  ) {
    // 构造可见范围和筛选条件 → 稳定排序并分页
    // 按本页 ID 批量读取关联 → 映射并返回分页结果
  }

  /** 校验当前记录并更新本次提交的字段。 */
  async update(id: string, input: UpdateTenantDto) {
    // 读取记录 → 校验状态 → 写入变更
  }

  // 需要独立命名的内部步骤放在公开入口之后，声明为 private。
}
```

涉及多项关联写入时，由写服务入口开启或加入事务，内部调用依次完成锁定、校验和写入，并传递同一个 EntityManager。

## 业务实现与共享代码

- 路由绑定与 DTO 校验归 controller 和 DTO，状态判断、金额规则、业务查询条件、结果映射、事务与幂等处理归拥有该操作的域服务。多步操作在服务入口按执行顺序展开；需要命名的步骤写成同一服务的私有方法。
- 可抽到公共目录的实现限于业务无关的基础设施和工具，例如参数解析、分页、日期格式转换、数据库连接和统一响应包装。即使多处查询都涉及金额或日期，各域的应收范围、到期判断与账期算法仍留在其业务所有者内。
- 两个服务出现相似流程时，各自保留业务条件。禁止为消除表面重复建立通用 CRUD 基类、接收业务开关的查询工具或接管领域事务的通用服务。
- 同一业务事实需要多个入口使用时，由归属域公开既有操作，调用方通过下述模块边界访问。保留唯一写入口及调用方事务，禁止把同一写规则复制到多个服务。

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
- 实体读取共享不等于可以跨域写入：`domain-writes/no-cross-domain-writes` 会拦截直接 Repository 写入。跨域变更必须调用数据归属域的公开服务。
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
| 工单与支出关联     | work-orders    | `WorkOrdersService`（完工暂存费用，验收事务内确认支出）                                       |
| 期初应收/应付      | bills/expenses | `BillingEngineService.createOpeningReceivable` / `ManualExpensesService.createOpeningPayable` |
| 领域事件           | events         | `OutboxPublisher`（与业务变更同事务写入）                                                     |

跨域写服务必须接收调用方 `EntityManager` 并留在同一事务；不得在子服务内擅自开启新事务。历史迁入在同一批次事务中调用数据归属域的写入服务。

## 账单与账期模型

- 多步出账事务应让读者从入口按顺序看出锁定对象、生成账单和推进游标的步骤。仅依赖输入的业务日期与金额计算可写为服务内的私有纯计算方法；负责写入的步骤显式接收事务使用的 `EntityManager`。
- `BillStatement` 是一次出账的单据，`Bill` 保存可核销的费用明细。已确认费用通过 `statementId` 归属整单，`issuedAmount` 保存出具金额。待抄费用确认时另行出账。历史单项单据沿用原编号和核销引用。
- 费用首次结清时写入 `amountLockedAt`，退款/冲正后也不解除金额锁定；普通调整和水电重算均不得覆盖原额。补收、减免、退款通过 `adjustsBillId` 关联的独立差额单（`adjustmentType`）处理，差额单金额同样不可覆盖；减免先抵扣欠额，剩余待退款登记实际退付后结清。退租按原单及有效差额单的周期合计折算租金。
- `PaymentAllocation.billId` 直接核销费用应收；一笔实收可核销多项费用，多付保留为未分配余额。单项收款不重新分摊其他费用的历史已收。
- 账期按交租日（`dueDate`，缺失时回落 `billingCycleStart`）所在自然月汇总，同一租约同月只有一个账期，按年份区分，名称为「一月账期」至「十二月账期」。
- `billingCycleStart` 是计费周期起点，不用于账期命名；`periodStart / periodEnd` 是该费用实际覆盖区间。账期仅查询派生，没有单号、持久状态或收款入口。
- 水电未抄表只挂起对应费用，不阻塞租金、服务费出账或游标推进；补读数每次只操作对应费用的表计。
- 退租出具一张结算账单并逐项保留正负费用，`settlementOffsetAmount` 保存组内非现金抵扣（合计为零），现金流水仅记录净收付。`Checkout.settlementBillIds` 关联本次全部费用单。
- 首次安装使用 `InitialRentalSchema1795478400000` 建表并写入初始化设置和费用字典，后续变更追加迁移。

## 同步流程与后台任务

- **请求内同步完成**：租客签约即生效并占用房间（收款独立在账单处理）、登记退租意向并将房间标为待退房、现场验收结清后终止租约、收款/退款/冲正、普通拿房终止、房间状态变更。请求结束即返回最终状态。租客合同可在起租日前录入，租期须在拿房合同期限内。原房续约保留合同编号；未约定到期退房时转为不定期续约。对外状态为已生效、续约中、到期未退房、已解约、已交割；原始签约到期日不可覆盖，退房责任按原约及后续固定期最晚承诺日判断。挂账退租已移除。
- **交割退出管理**：结束管理时冻结逐户账期、押金余额及未分配实收，保留实际房态和租约历史。档案记录接手方、经办人及确认时间。
- **后台任务**：强制清退。接口返回 202 + `taskId`，任务/步骤表记录进度；只有 `FAILED` 任务可重试，重试沿用原请求并跳过已成功步骤；应用启动时把中断的 `RUNNING` 任务恢复为 `PENDING` 继续执行；关闭时停止领取新任务并等待在途任务完成。
- 拿房合同只保留 `ACTIVE / EXPIRED / TERMINATED` 三种状态；录入即生效，到期后新签合同，已移除草稿、激活、作废和独立续租接口。强制清退通过 `isTerminating` 单独锁定操作：禁止新合同、自动到期和日常出账，失败后通过任务入口重试。公寓使用权随拿房合同变化。经营交割保留移交档案并终止管理。

## 运行时架构要点

- 全局前缀 `api/v1`（ADR-003）：业务端点为 `/api/v1/staff/<域>/...`（运营端 controller 自带 `staff/` 前缀）；`/api/health`、`/api/health/ready`、Swagger（`/api/api-docs`）属基础设施，不带版本号（`app.setup.ts`）。
- 成功响应由 `TransformInterceptor` 统一包装为 `{ data: ... }`；错误由 `HttpExceptionFilter` 统一为 `{ statusCode, message }`。
- 全局守卫：`SystemReadyGuard`（未初始化时拦截）、`ThrottlerGuard`（60s/120 次）；鉴权用 `JwtAuthGuard` + `PermissionsGuard`，装饰器：`@Public()`、`@Authenticated()`、`@RequirePermissions(...)`、`@RequireAny(...)`、`@CurrentUser()`。非公开路由未显式声明访问策略时默认拒绝。
- 全局 `ValidationPipe({ whitelist: true, transform: true })`；启动时用 zod 校验环境变量（`config/env.validation.ts`）。
- 安全中间件：helmet；CORS 由 `CORS_ORIGINS` 控制；密码用 bcryptjs 散列。
- `DailyBillingJob` 启动时补跑，每日 00:05 开始按同一业务日期先处理租约和拿房合同到期，再分别生成应收和应付。失败的阶段定时补跑，并发触发合并，关闭时等待在途任务。重启可安全重放，单合同出账失败仍记录在出账失败列表。
- 生产入口提供 `serve` 和 `migrate` 两个命令；迁移由 `deploy/deploy.sh` 以一次性 `api migrate` 容器在切换镜像前执行，失败则不切换。

## 租客业务回归预期

| 流程     | 成功后的业务结果                                                                                                 | 输入异常、重试与事务边界                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 签约     | 可在起租日前录入，签约即锁定房间，起租日前显示待入住，到日转为已出租，应收按出账提前天数生成，入住表底可以为零。 | 租期超出拿房合同期限或任一入住表底缺失时拒绝签约，房间仍可出租。                                             |
| 出账     | 租金按约定周期出账。缺水电读数时仅对应费用待确认，下一出账日照常推进。                                           | 同租约同周期并发补账只出一套有效费用。游标写入失败时当期费用一起回滚，可安全重试。                           |
| 收退款   | 单项收款仅核销指定费用，多付保留未分配余额。退原款先退未分配余额，再冲减原核销，保留原流水。                     | 同一请求重复提交只记一次；请求键改额重用或超过剩余可退金额应拒绝，账单已收额和退款流水保持原值。             |
| 退租结算 | 逐项列出费用并轧差，现场结清净额后终止租约和释放房间。                                                           | 净退付缺少退付方式时保留退租计划和房间占用，回滚验收、结算费用与现金流水；已结算的租约重复提交不能再次退付。 |

同一房间同时签约时只能有一个在住租约，失败方应看到房间占用原因。月付以原始起租日为锚点。1 月 31 日起租、交租日为 31 日时，二月取当月最后一天，三月恢复 31 日；当期预收房租与上期后付水电分别使用各自的覆盖区间。

提前退租责任以原约及后续固定期的最晚承诺日判断。租客单方提前退租计房租押金等额违约金，经营方单方计等额赔偿，协商退租两项均为零。可退押金、违约金、赔偿和定损分别开单，组内抵扣合计为零，只登记剩余净收付。

| 操作         | 成功后的状态                                                                                                 | 失败与重复提交                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| 原房续租     | 延长同一合同，保留房间占用、原签约日期、押金流水和已出账费用；未指定自动续租时沿用原约定。                   | 续租不能直接修改押金。同一结束日并发提交只记一次条款变更。                         |
| 换房交接     | 任意租期日可衔接新旧合同，旧房计租至交接前一天；办结时清算，未来交接的两房分别待退房、待入住，到日统一切换。 | 新约未能创建时，旧房结算、房态和资金变更一起回滚。原合同完成换房后重放不能再结转。 |
| 收款冲正     | 保留原收款，整笔负冲现金、未分配余额和各项核销，重算账单与关联押金；租约和占用保持原状。                     | 一笔原收款最多对应一笔红冲。已退款或已处置押金的原款拒绝冲正。                     |
| 租客结算作废 | 可恢复的无净现金结算作废后，恢复原租约和房间占用，作废结算费用并冲回押金退付流水。                           | 结算费用仍有净现金或房间不可恢复时整笔拒绝。重复作废不能再次冲回押金。             |

## 命令

- 单测：`pnpm --filter @rental-hub/api test`（Jest，`src/**/*.spec.ts`）
- 架构规则测试：`pnpm test:architecture`（Node test，验证自定义 ESLint 边界规则）
- 集成：`pnpm test:integration`（服务事务与数据库迁移，`test/**/*.integration-spec.ts`）
- e2e：`pnpm --filter @rental-hub/api test:e2e`（Jest + supertest，**连真实 PostgreSQL**；每个文件独立临时库，最多两个 worker，超时 60s）
- 迁移：根目录 `pnpm db:migrate` / `db:revert` / `db:show` / `db:generate`（底层为 `src/database/data-source.ts`）；schema 变更一律走迁移文件，发布迁移只做 expand
- 导出 OpenAPI 契约：`pnpm --filter @rental-hub/api generate:openapi`（契约工作流见根目录 AGENTS.md）

## 安全注意

- 生产数据库不映射宿主机端口（helmet / 限流 / CORS 默认配置见「运行时架构要点」）。
- 涉及鉴权/权限的改动，需同步检查对应守卫与 e2e 测试。

## 环境变量（后端）

模板见根目录 `.env.example`（环境变量统一放 monorepo 根目录）：

- `API_PORT`（默认 3006）、`JWT_SECRET`（生产至少 32 字符）、`JWT_EXPIRES_IN`、`BCRYPT_SALT_ROUNDS`、`CORS_ORIGINS`、`SETUP_TOKEN`（生产必填且至少 32 字符）、`TRUST_PROXY`（0~10 的受信代理跳数，默认 0）
- `DATABASE_URL`（生产数据库密码至少 32 字符；开发指向 Docker 开发库）、`TEST_DATABASE_URL`（集成与 e2e 专用，库名用作临时库前缀，账号需有 CREATEDB 权限）、`DB_SYNCHRONIZE`（生产必须 false）
- 生产不挂载 Swagger UI/JSON；新密码统一使用 `@StrongPassword()`（8–72 位，含字母和数字）。
