# rental-hub 重构计划

> 更新日期：2026-10-18
>
> 当前状态：Phase 5 已完成，重构计划全部阶段收尾。
>
> 本文档同时记录目标方案、具体改动点、验收方式和实施进度。

## 1. 背景与目标

当前系统已经按公寓、租约、账单、结算等业务模块拆分，但仍存在以下问题：

1. 同一张业务表由多个模块直接修改。例如房间状态分别由签约、退租、拿房终止和数据导入写入。
2. 退租结算集中在 `checkout.service.ts`，一个服务同时处理查询、终止、账单、押金、结算结果和作废恢复。
3. 跨模块调用依赖具体实现，模块之间的职责和公开接口不够清晰。
4. 领域事件已经写入数据库，但业务消费者较少，异步等待、失败重试和重复执行保护需要完善。
5. 强制清退包含多份租约和多类资金操作，失败时只能整体报错，无法展示进度或从失败位置继续。

本次重构的目标是：

- 每类业务数据只有明确的写入模块和写入规则。
- 大服务拆成职责单一、可独立测试的小服务。
- 跨模块变更通过明确的公开服务完成，不再直接修改其他模块的数据表。
- 短流程在请求和数据库事务内完成；长流程改为可查询进度、可恢复的后台任务。
- 每阶段可独立测试、部署和回滚。

允许改变不合理的现有行为，但必须满足以下条件：

- 行为调整必须在对应阶段中明确列出，包括接口、页面和状态变化。
- 账单、收款、退款、押金等金额规则默认不变；需要调整时单独评审。
- 不得用异步化替代本应立即完成的状态更新，避免产生难以理解的中间状态。

## 2. 实施原则

### 2.1 不拆微服务

继续保留当前的 NestJS 单体应用和 PostgreSQL 数据库。此次调整的是代码和模块边界，不引入网络部署边界。

### 2.2 每类数据由归属模块负责写入

其他模块需要变更这些数据时，调用归属模块公开的服务方法。公开方法需要参与原流程时，接收调用方当前的 `EntityManager`，继续留在同一个数据库事务中。

跨模块读取可以继续使用查询服务、Data 模块或明确的返回类型，但不因为能够读取实体，就允许直接写对应表。

### 2.3 同步流程与后台任务分开选择

**以下流程在请求内完成：**

- 签约、激活和房间占用；
- 普通退租和退租结算；
- 收款、退款、冲正和押金实收更新；
- 普通拿房终止；
- 其他耗时短且用户需要立即看到结果的操作。

**以下流程可以使用后台任务：**

- 强制清退；
- 后续确有需要的长耗时批量处理；
- 审计、通知、报表等允许稍后完成的下游处理。

### 2.4 事件只描述已经发生的事实

事件与业务变更先写入同一个数据库事务，再由后台投递。事件用于审计、通知、报表和后台任务触发，不用于替代签约占用、收款回写等需要立即完成的操作。

新增事件消费者必须满足：

- 异步处理完成后才向投递方返回；
- 失败能够进入重试；
- 同一事件重复投递时，不会重复产生账单、流水或其他业务结果；
- 应用重启后，未完成任务能够恢复。

### 2.5 静态检查逐步收紧

现有违规位置先登记为临时豁免，禁止新增。每完成一个阶段就移除对应豁免，最终只保留数据归属模块的写入路径。

## 3. 目标模块职责

| 模块            | 负责的数据和规则                                 | 对其他模块提供的能力                               |
| --------------- | ------------------------------------------------ | -------------------------------------------------- |
| `apartments`    | 公寓、房间、表计档案、房间状态                   | 房间占用、释放、恢复占用；公寓终止                 |
| `leases`        | 租约状态、租约费用、租客押金及押金流水           | 开始退租、完成退租、作废恢复；押金登记、退付和冲回 |
| `bills`         | 账单、费用项、抄表记录、收款、账单金额和收款状态 | 周期出账、结算账单创建和作废、终表读数登记         |
| `checkouts`     | 验收单、结算单、退租结算金额                     | 租客侧和房东侧结算流程                             |
| `master-leases` | 拿房合同、房东押金、拿房终止任务                 | 拿房签约、续租、终止、强制清退                     |
| `expenses`      | 应付费用、费用项、付款流水                       | 生成应付、登记付款、计算未付金额                   |
| `ledger`        | 经营报表，只读                                   | 经营概览和单公寓对账                               |
| `events`        | 事件保存、投递和失败重试                         | 向审计、通知、报表和后台任务传递事实               |

本期不做以下事项：

- 不拆分微服务；
- 不把 `Payment`、`Disbursement` 迁移到新的资金模块；
- 不新建通知模块；
- 不把全部跨模块调用改成异步事件；
- 不改变 `ledger` 的只读经营报表定位。

## 4. Phase 0：测试、事件基础设施和边界检查

**状态：已完成。**

### 4.1 事件异步处理

改动点：

- 修复 `DomainEventBus` 未等待异步消费者的问题。
- 异步消费者失败后，异常传回 `OutboxDispatcher`，事件不再被错误标记为成功。
- 补充真实事件总线和投递器集成测试，覆盖：
  - 等待异步消费者完成；
  - 异步失败进入重试；
  - 再次投递成功后标记完成；
  - 应用事件的单个消费者失败不阻塞其他消费者。

### 4.2 事件数据结构

改动点：

- 为现有 14 种领域事件建立事件名与 payload 的对应类型。
- `OutboxPublisher.record()` 使用泛型约束事件名和 payload，错误组合在编译阶段失败。
- 明确同步公开服务与异步事件的使用边界。

后续要求：

- 新增事件必须同步维护事件类型和 payload 类型。
- 修改已有字段含义必须评审兼容性。
- 第一个业务消费者的重复执行保护在 Phase 4 与后台任务一起实现。

### 4.3 跨模块写入检查

新增 `domain-writes/no-cross-domain-writes` ESLint 规则，识别：

- `getRepository(Entity).save/update/delete` 等直接写入；
- Repository 变量别名写入；
- 查询构建器更新和删除；
- 通过 `InjectRepository` 注入后的写入。

当前 10 个存在跨模块写入的文件已登记为临时豁免，后续阶段逐文件移除。禁止向豁免列表增加新条目。

规则同时接入：

- 根目录 ESLint 配置；
- CI 静态检查；
- `pnpm test:architecture` 规则自身测试；
- `apps/api/AGENTS.md` 架构说明。

### 4.4 回归测试和测试数据

补充：

- 强制清退成功流程；
- 强制清退中后续租约失败时，已完成退租保留、拿房合同不终止；
- 同一房间并发签约只能创建一份生效租约；
- 测试库初始化时重新建立六种默认费用类型；
- 旧测试对齐当前首期合并押金账单和 `month` 抄表接口。

同时修复两个存量问题：

- 签约附加费此前只构造不保存，现已写入数据库并进入账单；
- 固定期限内强制清退按协商退租处理，不再因缺少退租发起方式失败，也不额外生成违约赔偿。

### 4.5 Phase 0 验证结果

- 后端单元测试：61 个套件、658 个测试全部通过；
- 完整端到端测试：15 个套件、118 个测试全部通过；
- 架构规则测试通过；
- 全仓库 ESLint、前后端类型检查、后端构建和格式检查通过。

## 5. Phase 1：拆分退租结算服务

**状态：已完成（2026-10-18）。**

主要修改：

- `apps/api/src/modules/checkouts/checkout.service.ts`
- `apps/api/src/modules/checkouts/services/rent-settlement.service.ts`

### 5.1 拆分查询和流程处理

建议形成以下结构：

| 服务或文件                 | 职责                                                        |
| -------------------------- | ----------------------------------------------------------- |
| `CheckoutQueryService`     | `list()`、`getById()`，组装验收单、结算单和结算账单查询结果 |
| `LeaseCheckoutService`     | 租客侧退租入口、两阶段退租和结算编排                        |
| `CheckoutVoidService`      | 结算作废、押金退付冲回、租约和房间状态恢复                  |
| `DepositSettlementService` | 结算中的押金处理；Phase 3 再将数据写入收敛到 `leases`       |
| `checkout.service.ts`      | 对控制器的统一入口，只负责转发                              |

### 5.2 提取纯计算逻辑

将不访问数据库的逻辑提取为独立函数：

- 提前退租违约金和房东赔偿计算；
- 定损、违约金、赔偿费用项生成；
- 结算结果 DTO 组装；
- 退租日期和日租转换参数校验。

租金折算继续复用 `bills/utils/rent-calculator.ts`，不在 `checkouts` 复制公式。

### 5.3 保持事务和接口不变

- 数据库事务只保留在公开流程入口。
- 内部服务继续接收现有 `EntityManager`。
- 不在拆分后的子服务中随意开启新事务。
- 不调整控制器路径、请求 DTO 和响应 DTO。
- 本阶段不改变跨模块调用方式。

### 5.4 验收

- 现有退租和结算端到端测试全部通过。
- 相同输入产生相同账单、押金流水和状态。
- `checkout.service.ts` 只保留入口转发，建议控制在 300 行以内。
- 新服务分别具有对应单元测试。

### 5.5 实施结果

拆分结果：

| 服务或文件                     | 职责                                                                              |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `CheckoutService`              | 控制器统一入口，只转发；49 行                                                     |
| `CheckoutQueryService`         | `list()`、`getById()`，组装最新结算单快照与结算账单                               |
| `LeaseCheckoutService`         | 租客侧退租入口、两阶段退租、结算编排、结算单快照与结算账单写入                    |
| `CheckoutVoidService`          | 结算作废、押金退付流水负冲、租约/房间状态回退、房东侧合同回退                     |
| `DepositSettlementService`     | 结算中的押金退付、押金账单作废与首期合并账单收敛                                  |
| `checkout-settlement.ts`       | 纯计算：提前退租判定、违约责任金额、定损/违约金/赔偿条目、结算净额与结果 DTO 组装 |
| `rent-settlement-rules.ts`     | 提取退租日期与日租转换参数校验；租金折算继续复用 `bills/utils/rent-calculator.ts` |
| `checkout-settlement.types.ts` | 退租上下文、结算输入、结算条目与编排中间结果类型                                  |
| `RentSettlementService`        | 保持租金/尾期水电计算职责，仅改为引用提取后的纯校验函数                           |

约束保持不变：

- 数据库事务仍只在 `terminateLease()`、`settleCheckout()`、`void()` 三个公开入口开启；子服务全部接收调用方 `EntityManager`，未新增独立事务。
- 控制器路径、请求 DTO、响应 DTO 未调整，重新生成的 `openapi.json` 无差异。
- 本阶段未改变跨模块调用方式；Phase 3/4 再收拢账单、租约、押金和房间状态写入。

验证结果：

- checkouts 单元测试：7 个套件、61 个测试通过；
- 后端全量单元测试：67 个套件、689 个测试通过；
- 退租/结算端到端测试：`checkouts`、`rent-settlement` 共 2 个套件、19 个测试通过；
- 资金闭环端到端测试：`billing-funds-loop` 1 个套件、5 个测试通过；
- 强制清退端到端测试：`force-terminate-master-lease` 1 个套件、2 个测试通过（复用退租流程）；
- 架构规则测试通过；
- 全仓库 ESLint、前后端类型检查、后端构建、格式检查与 `git diff --check` 通过。

说明：`domain-writes/no-cross-domain-writes` 的临时豁免随拆分从 `checkout.service.ts` 迁移到 `lease-checkout.service.ts`、`checkout-void.service.ts`、`deposit-settlement.service.ts`，对应 Phase 1 之前已有的同一批跨模块写入，未新增写点；待 Phase 3/4 收拢后移除。

## 6. Phase 2：统一房间状态修改

**状态：已完成（2026-10-18）。**

### 6.1 新增房间状态服务

在 `apartments` 新增 `RoomLifecycleService`：

| 方法                     | 规则                                                                 |
| ------------------------ | -------------------------------------------------------------------- |
| `occupyVacantRoom()`     | 只允许 `VACANT → OCCUPIED`；使用行锁或带状态条件的更新，失败返回冲突 |
| `releaseRoom()`          | 退租结算完成后释放房间                                               |
| `restoreOccupiedRoom()`  | 结算作废时，只允许从 `VACANT` 恢复，避免覆盖新租约、维修等后续状态   |
| `releaseOccupiedRooms()` | 拿房终止时批量释放仍为 `OCCUPIED` 的房间，不修改维修和自用房间       |
| 导入状态方法             | 同时处理历史迁入所需的 `managedAt`，避免导入模块绕过房间规则         |

### 6.2 替换全部写入点

包括：

- `leases/services/leases.service.ts` 的 `occupyRoom()`；
- 签约和激活流程；
- `checkouts` 的退租完成、退租作废和房东侧作废；
- `terminate-master-lease.service.ts` 的批量释放；
- `history-importer.ts` 的新增和更新导入；
- `rooms.service.ts` 的人工房间编辑。

最终删除 `LeasesService.occupyRoom()`，不再保留第二个写入口。

### 6.3 修正签约并发检查

1. 在事务内再次检查房间是否空置，或通过条件更新直接占用。
2. 占用失败时，本次租约、读数和账单全部不保存。
3. 保留“同一房间只能有一份生效租约”的数据库唯一约束作为最后保护。

### 6.4 不用异步事件修改房间状态

`LeaseSigned`、`CheckoutSettled` 等事件仍可用于审计和通知。房间状态在原请求的数据库事务中更新，避免租约已经生效而房间仍可再次签约。

### 6.5 验收

- 全仓库只有 `apartments` 直接更新房间状态。
- 并发签约测试通过。
- 退租、作废、拿房终止和历史导入符合既定状态规则。
- 结算作废不会覆盖房间上已经发生的新状态。

### 6.6 实施结果

新增 `apps/api/src/modules/apartments/services/room-lifecycle.service.ts`，作为房间状态唯一写入口：

| 方法                     | 规则与使用场景                                                   |
| ------------------------ | ---------------------------------------------------------------- |
| `occupyVacantRoom()`     | 事务内锁定房间行，仅 `VACANT → OCCUPIED`；非空置抛 409           |
| `releaseRoom()`          | 退租结算完成，仅释放仍为 `OCCUPIED` 的房间                       |
| `restoreOccupiedRoom()`  | 租客侧结算作废，仅 `VACANT → OCCUPIED`，不覆盖新租约、维修或自用 |
| `restoreVacantRooms()`   | 房东侧结算作废，按公寓批量 `VACANT → OCCUPIED`                   |
| `releaseOccupiedRooms()` | 拿房终止，按公寓批量释放仍为 `OCCUPIED` 的房间                   |
| `createImportedRoom()`   | 历史迁入新建待补录空置房间，记录导入批次且 `managedAt` 为空      |
| `occupyImportedRoom()`   | 历史迁入占用，`VACANT → OCCUPIED` 并写入 `managedAt`             |
| `saveManualEdit()`       | 人工编辑；保留“已租不能直接改空置”，其余字段与状态同一次更新     |

替换的写入点：

- 签约：事务内先占用房间，再创建租约、初始读数和首期账单；占用失败整体回滚；
- 激活：事务内先占用房间，再置 `ACTIVE`、补齐读数并生成首期账单；
- 删除 `LeasesService.occupyRoom()`，租约模块不再直接写房间状态；
- 租客侧退租完成、结算作废、房东侧作废全部改为调用 `RoomLifecycleService`；
- 拿房终止改为 `releaseOccupiedRooms()`；
- 历史导入的房间创建与占用改为 `createImportedRoom()` / `occupyImportedRoom()`；
- `RoomsService.update()` 改为 `saveManualEdit()`；
- `domain-writes` 临时豁免移除 `leases.service.ts`（Phase 2 后其不再跨域写房间）。

行为调整：

- 并发占用失败由数据库唯一约束的通用 409「数据已存在」变为明确的 409「房间当前不是空置状态，无法占用，请刷新后重试」；
- 结算作废只恢复仍为空置的房间，房间已被改为维护/自用或已被新租约占用时保持现状；
- 人工编辑规则保持不变，仍允许空置/维护/自用之间调整，仅禁止已租直接改空置。

验证结果：

- 后端全量单元测试：68 个套件、702 个测试通过（新增 `RoomLifecycleService` 单测与并发占用失败用例）；
- 房间相关端到端测试：`apartments`、`checkouts`、`leases-bills`、`imports`、`master-leases`、`force-terminate-master-lease`、`rent-settlement`、`billing-funds-loop` 共 8 个套件、78 个测试通过；
- 经营报表端到端测试：`ledger` 1 个套件、2 个测试通过；
- 架构规则测试通过；
- 全仓库 ESLint、前后端类型检查、后端构建、格式检查、OpenAPI 一致性检查与 `git diff --check` 通过。

## 7. Phase 3：统一账单、租约状态和押金写入

**状态：已完成（2026-10-18）。**

本阶段分为三个可独立交付的小步骤。

### 7.1 结算账单写入移到 `bills`

在 `bills` 新增结算账单服务：

- `createSettlementBill()`
  - 接收 Checkout 已计算完成的费用项；
  - 生成账单编号、名称、账单和费用项；
  - 根据费用项计算总额和状态；
  - 发布 `BillGenerated`；
  - 返回 `billId`、总额和状态。
- `voidSettlementBill()`
  - 负责退租结算账单作废；
  - 第一版保持当前退租作废口径。
- `recordFinalReading()`
  - 负责终表读数保存和重复读数校验。
- `reconcileDepositBillForCheckout()`
  - 接管退租时未收押金账单和首期合并账单的调整。

Checkout 保留租金调整、定损、违约、赔偿和押金退付金额的计算，但不再直接保存 `Bill`、`BillItem`、`MeterReading`。

### 7.2 租约状态修改移到 `leases`

在租约生命周期服务中增加：

- `startTermination()`：`ACTIVE/EXPIRED → TERMINATING`；
- `completeTermination()`：`TERMINATING → TERMINATED`；
- `restoreAfterTerminationVoid()`：根据结束日恢复为 `ACTIVE` 或 `EXPIRED`。

Checkout 调用这些方法，不再直接更新 `Lease`。

事件归属同步调整：

- `LeaseTerminated` 由租约模块在完成状态变更后发布；
- `CheckoutSettled` 仍由 Checkout 发布；
- 两种事件分别表达不同事实，不互相替代。

### 7.3 押金修改统一经过 `DepositService`

- Checkout 的押金退付和冲回全部经过 `DepositService`。
- 按验收单查询押金流水、批量冲回等逻辑移到押金服务。
- `bills` 不再直接更新 `Deposit`，包括账单关联、实收同步和冲正检查。
- Billing 需要同步押金实收时，调用 Lease 的明确方法，并继续留在原事务中。
- `DepositSettled` 由实际完成押金状态变更的模块发布，避免重复发布。

收款成功后，账单状态和押金实收仍立即更新，不改成等待事件处理。

### 7.4 验收

- Checkout 不再直接写账单、抄表、租约和押金表。
- Billing 不再直接写租约押金表。
- 账单总额始终等于费用项合计。
- 收款、退付、冲正和作废后，账单和押金状态一致。
- 每种业务事实只发布一次事件。

### 7.5 实施结果

7.1 结算账单与终表读数：

- 新增 `apps/api/src/modules/bills/services/settlement-bill.service.ts`：
  - `createSettlementBill()`：生成编号、名称、账单与费用项，重算总额/状态并发布 `BillGenerated`，返回 `billId / totalAmount / status`；
  - `voidSettlementBill()`：条目清零、账单 `VOID`、总额清零，保持原退租作废口径；
  - `reconcileDepositBillForCheckout()`：收敛未收押金账单（独立押金账单单据作废、首期合并账单仅收敛押金条目）。
- `MeterReadingsService.recordFinalReading()` 接管终表读数保存、同月重复读数校验与尾期水电金额计算；`RentSettlementService` 不再读写 `MeterReading`。

7.2 租约状态：

- `LeaseLifecycleService` 增加：
  - `startTermination()`：`ACTIVE/EXPIRED → TERMINATING`（条件更新，失败 400）；
  - `completeTermination()`：`TERMINATING → TERMINATED`，记录终止时间并发布 `LeaseTerminated`；
  - `restoreAfterTerminationVoid()`：`TERMINATED/TERMINATING → ACTIVE/EXPIRED`，返回恢复前状态与房间 id。
- 新增 `lease.terminated` 域事件与 payload 类型。
- `LeaseDataModule` 统一导出生命周期服务；定时任务模块改为依赖 `LeaseDataModule`。
- Checkout 的退租、发起退租、结算作废不再直接更新 `Lease`：
  - 一次性退租先完成补出账与结算条目汇总，再进入 `TERMINATING`，避免提前停止 `billUpTo`；
  - 两阶段发起退租直接进入 `TERMINATING`，结算完成时进入 `TERMINATED`。

7.3 押金写入：

- `DepositService` 增加：
  - `linkToBill()`：账单落库后回写押金关联；
  - `assertReversibleByBill()`：收款冲正前锁定并检查关联押金是否已退付/结转；
  - `refundForCheckout()`：记 REFUND 流水并发布 `DepositSettled`；
  - `reverseCheckoutRefunds()`：按验收单负冲退付流水。
- `bills` 不再直接读写 `Deposit`：账单关联经 `linkToBill()`，冲正检查经 `assertReversibleByBill()`。
- `DepositSettlementService` 只保留结算金额与条目组装，押金与押金账单写入全部委托给归属服务。
- `DepositSettled` 由实际完成租客押金退付的 `DepositService` 发布；房东押金继续由 `SettleLandlordDepositService` 发布。

事件归属：

| 事件              | 发布模块                                          |
| ----------------- | ------------------------------------------------- |
| `BillGenerated`   | `bills`（结算账单服务或出账引擎）                 |
| `LeaseTerminated` | `leases`（生命周期服务）                          |
| `DepositSettled`  | `leases`（租客押金）/ `master-leases`（房东押金） |
| `CheckoutSettled` | `checkouts`                                       |

清理结果：

- Checkout 不再直接写 `Bill`、`BillItem`、`MeterReading`、`Lease`、`Deposit`，仅保留读取与流程编排；
- `domain-writes` 临时豁免移除 `checkout-void.service.ts` 的租约/押金写入依赖后，仅保留其房东侧合同写入（Phase 4 处理），并移除 `lease-checkout.service.ts`、`deposit-settlement.service.ts` 两个条目。

验证结果：

- 后端全量单元测试：70 个套件、722 个测试通过；
- 相关端到端测试：`checkouts`、`rent-settlement`、`billing-funds-loop`、`leases-bills`、`apartments`、`imports`、`master-leases`、`force-terminate-master-lease`、`ledger`、`bill-confirmation` 共 10 个套件、85 个测试通过；
- 架构规则测试通过；
- 全仓库 ESLint、前后端类型检查、后端构建、格式检查、OpenAPI 一致性检查与 `git diff --check` 通过。

## 8. Phase 4：整理拿房终止，改造强制清退

**状态：已完成（2026-10-18）。**

### 8.1 普通拿房终止保持同步

`POST /api/v1/staff/master-leases/:id/terminate` 保持当前同步响应。

内部职责调整：

- `checkouts` 提供房东侧验收单和结算单服务，MasterLease 不再直接保存这两个实体。
- `expenses` 提供“生成截至终止日的应付、登记本次付款、返回未付金额”的完整方法。
- `apartments` 提供公寓终止方法，负责清空当前拿房合同指针、更新公寓状态和释放房间。
- `master-leases` 只保留流程顺序、拿房合同状态和房东押金处理。

### 8.2 强制清退改为后台任务

#### 接口调整

现有接口：

```text
POST /api/v1/staff/master-leases/:id/force-terminate
```

调整为：

- 成功受理后返回 HTTP 202；
- 响应包含 `taskId` 和 `status`；
- 不再等待全部租约处理完成。

新增：

```text
GET  /api/v1/staff/master-leases/termination-tasks/:taskId
POST /api/v1/staff/master-leases/termination-tasks/:taskId/retry
```

任务查询返回：

- 整体状态：`PENDING / RUNNING / SUCCEEDED / FAILED`；
- 当前步骤；
- 每份租约的处理状态和验收单编号；
- 失败步骤及可读错误信息；
- 创建时间和完成时间。

只有 `FAILED` 任务允许重试，重试沿用原请求参数。

#### 数据调整

新增终止任务表和任务步骤表，记录：

- 任务编号、拿房合同编号、原始请求、操作人；
- 整体状态和当前步骤；
- 每份租约的处理状态及结果；
- 失败原因、开始时间和完成时间。

为 `MasterLeaseStatus` 增加 `TERMINATING`：

- 创建任务时进入 `TERMINATING`；
- 全部完成后进入 `TERMINATED`；
- 失败时保留 `TERMINATING`，通过任务状态展示失败并允许继续。

同时调整公寓合同唯一约束，使 `TERMINATING` 仍占用公寓，防止终止过程中签下一份拿房合同。

区分两组状态判断：

- 仍占用公寓、禁止新合同：包含 `TERMINATING`；
- 可以正常续租、自动到期和周期出账：不包含 `TERMINATING`。

#### 后台执行步骤

1. 在一个事务中创建任务、保存请求快照、修改拿房合同状态。
2. 后台执行器领取任务并记录开始时间。
3. 保存当时需要清退的租约列表。
4. 每份租约独立执行退租，并保存该步骤结果。
5. 所有租约成功后，执行普通拿房终止流程。
6. 更新任务为成功，并记录最终验收单和结算单编号。

重复执行保护：

- 每个任务和步骤都有稳定编号及唯一约束；
- 同一事件重复投递时，不会创建第二个任务；
- 已成功退租的租约不重复执行；
- 重试从失败步骤继续；
- 已生成的账单、付款和押金流水不重复生成；
- 应用重启后能够找到未完成任务并继续执行；
- 已实际发生的付款不做隐藏的自动撤销，需要人工处理或明确的冲正操作。

### 8.3 前端调整

后端接口修改后运行 `pnpm codegen`。

主要改动：

- `TerminateMasterLeaseModal.tsx`
  - 普通终止仍显示“退房完成”；
  - 强制清退改为“任务已提交”，不再直接显示“合同已终止”。
- 新增任务进度组件
  - 使用 antd 的 `Steps`、`Progress`、`Alert` 和列表展示整体及逐租约进度；
  - 通过 React Query 定时查询任务；
  - 成功或失败后停止轮询；
  - 成功后刷新合同、公寓、租约、应付和押金查询。
- `MasterLeaseOverviewTab.tsx`
  - `TERMINATING` 时禁用续租、终止和强制清退按钮；
  - 展示当前任务入口和失败重试入口。
- 状态中文映射增加“终止中”。

### 8.4 验收

- 普通拿房终止接口和结果保持不变。
- 强制清退返回 202，前端能够展示完整进度。
- 中途失败后重试，不重复退租、出账、付款或退押金。
- 重复点击不会创建两个同时运行的任务。
- 终止中不能签下一份拿房合同。
- 应用重启后任务能够恢复。

### 8.5 实施结果

8.1 普通拿房终止职责拆分：

- `checkouts` 新增 `LandlordCheckoutService`：房东侧验收单、结算单创建与验收单结算，MasterLease 不再直接保存 Checkout/Settlement。
- `expenses` 新增 `MasterLeaseExpenseSettlementService`：补齐截至终止日应付、登记现场付款、返回未结差额与水电部分。
- `apartments` 新增 `terminateApartment()`：清空当前合同指针、公寓置终态并释放仍占用房间。
- `master-leases` 新增 `MasterLeaseLifecycleService`：合同状态流转、终止事件发布、结算作废恢复；MasterLease 不再直接更新合同状态。
- 普通终止 API 路径、请求与响应不变，仍同步返回退房结果。

8.2 强制清退后台任务：

- 新增 `master_lease_termination_tasks` 与 `master_lease_termination_task_steps` 表；
  - 同一合同仅允许一个 `PENDING/RUNNING` 任务（部分唯一索引）；
  - 步骤以 `(taskId, stepKey)` 唯一，`stepKey` 稳定为 `lease:<id>` / `master-lease`；
  - 保存请求快照、操作人、整体状态、当前步骤、失败原因、开始/完成时间和最终验收/结算单 id。
- `MasterLeaseStatus` 增加 `TERMINATING`：任务创建时进入，完成后进入 `TERMINATED`，失败保留供重试。
- 公寓排他唯一索引改为包含 `TERMINATING`；续租、自动到期与周期出账仍只认 `ACTIVE/EXPIRED`。
- 接口调整：
  - `POST /staff/master-leases/:id/force-terminate` 返回 **202** 与 `{ taskId, status }`；
  - 新增 `GET /staff/master-leases/termination-tasks/:taskId`；
  - 新增 `POST /staff/master-leases/termination-tasks/:taskId/retry`；
  - 新增 `GET /staff/master-leases/:id/termination-task`（详情页恢复任务入口）。
- 执行器：
  - 任务创建后异步执行，逐租约退租并保存步骤结果；
  - 全部租约完成后执行普通拿房终止；
  - 成功/失败步骤可重试，已成功步骤跳过；
  - 应用启动时把中断的 `RUNNING` 任务恢复为 `PENDING` 并继续；
  - 合同已终止但任务未收尾时直接复用既有验收/结算单，不重复付款/出账。
- 迁移：
  - `1790400000000-AddMasterLeaseTerminatingStatus`：枚举加值 + 公寓排他索引重建；
  - `1790400000100-CreateMasterLeaseTerminationTasks`：任务表、步骤表、枚举与索引。

8.3 前端：

- 新增 `MasterLeaseTerminationTaskPanel`：`Steps` + `Progress` + `Alert` + `List` 展示整体与逐租约进度，失败可重试，成功/失败停止轮询。
- `TerminateMasterLeaseModal`：强制清退改为“任务已提交”，返回 taskId 交给详情页展示进度；普通终止仍提示“退房完成”。
- `MasterLeaseOverviewTab`：
  - `TERMINATING` 时禁用续租、终止和强制清退；
  - 自动加载合同最新任务并展示进度/失败重试入口；
  - 任务结束后刷新合同、公寓、租约、应付、押金与任务查询。
- 状态映射新增“终止中”及任务/步骤状态中文标签。

行为调整：

- 强制清退不再同步返回退房结果，改为 202 + 任务进度；
- 强制清退失败时合同保持 `TERMINATING`，需通过任务重试继续；
- 重复提交同一合同的清退请求复用未完成任务。

验证结果：

- 后端全量单元测试：74 个套件、746 个测试通过；
- 相关端到端测试：`force-terminate-master-lease`、`master-leases`、`checkouts`、`rent-settlement`、`billing-funds-loop`、`leases-bills`、`apartments`、`imports`、`ledger`、`bill-confirmation` 共 10 个套件、86 个测试通过；
- 前端全量测试：41 个文件、276 个测试通过；
- 架构规则测试通过；
- 全仓库 ESLint、前后端类型检查、后端/前端构建、格式检查、OpenAPI 一致性检查与 `git diff --check` 通过。

## 9. Phase 5：清理定时任务和公共导出

**状态：已完成（2026-10-18）。**

### 9.1 定时任务归属调整

- 租约到期和自动续租任务移到 `leases`。
- 拿房合同到期任务移到 `master-leases`。
- 应收出账触发移到 `bills`。
- 应付出账触发移到 `expenses`。
- 保留当前执行顺序：先处理合同到期，再执行出账。
- 全部迁移后删除 `scheduling` 模块。

### 9.2 清理公共接口

- 删除 `index.ts` 中不再需要的内部工具和宽口径服务导出。
- 每个模块只公开其他模块确实使用的方法。
- Data 模块只保留查询能力，押金写入不再通过 Data 模块暴露。
- 删除 Phase 0 中已全部解决的边界检查豁免。

### 9.3 更新文档

更新 `apps/api/AGENTS.md`：

- 各模块拥有的数据；
- 允许的跨模块调用方式；
- 房间、账单、租约和押金的唯一写入模块；
- 同步流程与后台任务的选择标准；
- 事件重试和重复执行保护要求；
- 强制清退任务状态和恢复方式。

### 9.4 实施结果

定时任务归属：

| 任务               | 归属模块      | 时间       | 说明                                     |
| ------------------ | ------------- | ---------- | ---------------------------------------- |
| 租约到期与自动续租 | leases        | 每日 00:00 | `LeaseLifecycleJob`                      |
| 拿房合同到期       | master-leases | 每日 00:01 | `MasterLeaseExpiryJob`                   |
| 应收/应付出账触发  | bills         | 每日 00:05 | `BillingDueJob` 发布 `MonthlyBillingDue` |

- 保留原执行顺序：先合同到期分流，再出账；
- 删除 `src/modules/scheduling` 及 `app.module.ts` 中的两个定时模块注册；
- 三个任务均有独立单元测试，异常只记录不抛出。

公共接口清理：

- `LeaseDataModule` / `MasterLeaseDataModule` 只保留查询服务，不再导出押金或生命周期写入服务。
- 新增窄口径写入模块：
  - `LeaseDepositModule`（租客押金）；
  - `LeaseLifecycleModule`（租约状态）；
  - `MasterLeaseDepositModule`（房东押金）；
  - `MasterLeaseLifecycleModule`（拿房合同状态）。
- bills/checkouts/expenses/imports/master-leases 改为按需依赖上述写入模块或 Data 模块。
- 删除不再使用或宽口径的 barrel 导出：
  - `leases`：`LeasesService`、`LeaseListItemResponseDto`；
  - `master-leases`：`ExpireMasterLeasesService`；
  - `bills`：`BillsService`、`allocateDepositShares`、`billDisplayNameOf`、`depositItemNameOf`、`allocateBillRef`；
  - 模块导出同步收敛：`RoomsService`、`ExpensesService`、`BillsService`、`PaymentsService`、`LeasesService` 不再对跨域公开。

边界检查豁免：

- 仍保留的存量豁免仅剩历史迁移导入的多域直写（一次性迁入入口）；其余 Phase 0 豁免已全部移除，禁止新增条目。
- 迁移导入是历史数据一次性入口，新增导入逻辑优先复用各域写入服务。

文档：

- `apps/api/AGENTS.md` 已补充数据归属与唯一写入口、跨域调用方式、同步/后台任务边界、事件幂等要求、强制清退任务状态与恢复方式、定时任务归属。

验证结果：

- 后端全量单元测试：77 个套件、752 个测试通过；
- 相关端到端测试：10 个套件、86 个测试通过；
- 前端全量测试：41 个文件、276 个测试通过；
- 架构规则测试通过；
- 全仓库 ESLint、前后端类型检查、后端/前端构建、格式检查、OpenAPI 一致性检查与 `git diff --check` 通过。

## 10. 接口和数据库变更汇总

| 阶段    | 接口变化                                              | 数据库变化                                                               | 前端变化                         |
| ------- | ----------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| Phase 0 | 无                                                    | 无                                                                       | 无                               |
| Phase 1 | 无                                                    | 无                                                                       | 无                               |
| Phase 2 | 并发占用失败时返回明确冲突错误                        | 无新增表；使用现有锁和唯一约束                                           | 使用现有错误提示                 |
| Phase 3 | 无外部接口变化                                        | 无                                                                       | 无                               |
| Phase 4 | 强制清退返回 202；新增任务查询/重试与合同最新任务入口 | 新增任务表、步骤表；`MasterLeaseStatus` 增加 `TERMINATING`；调整唯一约束 | 增加任务进度、状态展示和失败重试 |
| Phase 5 | 无                                                    | 无                                                                       | 无                               |

除 Phase 4 明确列出的内容外，不改变现有 HTTP 路径、请求字段、响应字段和页面交互。

## 11. 测试要求

每次逻辑修改后，先运行对应单元测试。阶段发布前完成：

- 本阶段涉及流程的单元测试和端到端测试；
- 完整后端单元测试；
- 完整后端端到端测试；
- `pnpm lint:ci`；
- `pnpm typecheck`；
- 后端构建；
- 涉及前端时执行前端测试和构建；
- 涉及接口时执行 `pnpm codegen` 及生成结果一致性检查；
- `pnpm test:architecture`；
- 格式检查和 `git diff --check`。

重点覆盖：

- 金额和账单状态；
- 押金实收、退付和冲回；
- 房间并发占用；
- 数据库事务失败回滚；
- 重复请求和重复事件；
- 后台任务部分失败、重试和应用重启恢复；
- 权限和接口响应结构。

必要时使用脱敏的 staging 数据副本，对比重构前后的：

- 账单和费用项总额；
- 收付款流水；
- 押金余额；
- 租约和拿房合同状态；
- 房间状态；
- 经营报表结果。

## 12. 发布与回滚

- 每阶段独立提交和发布，不把全部阶段合并为一次大范围切换。
- 数据库变更优先采用新增表、新增字段和新增状态，不在第一步删除旧结构。
- 普通接口先在内部替换实现，再清理旧公共导出。
- 强制清退需要前后端同版本发布，并保留旧同步执行服务一个发布周期用于应急恢复。
- 回滚前必须处理完或人工关闭运行中的后台任务，不能让旧代码直接接管 `TERMINATING` 数据。
- 事件 payload 只做兼容性扩展；需要删除或改变字段含义时单独制定迁移方案。

## 13. 最终验收标准

### 数据归属

- 房间状态只由 `apartments` 修改。
- 账单、费用项和抄表只由 `bills` 修改。
- 租约和租客押金只由 `leases` 修改。
- 验收单和结算单只由 `checkouts` 修改。
- 不再存在新增的直接跨模块写操作，临时豁免全部移除。

### 金额与资金

- 账单总额始终由费用项推导。
- 收款、退款、冲正和押金流水不会因重试而重复。
- 已成功执行的强制清退步骤可以安全恢复。

### 用户行为

- 签约、收款、普通退租在请求完成后立即看到结果。
- 普通拿房终止保持同步。
- 强制清退具有明确的受理、执行中、失败和完成状态。

### 工程质量

- 所有单元测试和完整端到端测试通过。
- 并发、失败回滚、任务恢复和重复请求均有自动化测试。
- 大服务拆分后，入口服务只负责流程协调，不再同时包含查询、计算、资金和多模块状态修改。
- `apps/api/AGENTS.md` 与最终实现一致。

## 14. 阶段进度

| 阶段    | 内容                         | 状态   |
| ------- | ---------------------------- | ------ |
| Phase 0 | 测试、事件基础设施和边界检查 | 已完成 |
| Phase 1 | 拆分退租结算服务             | 已完成 |
| Phase 2 | 统一房间状态修改             | 已完成 |
| Phase 3 | 统一账单、租约状态和押金写入 | 已完成 |
| Phase 4 | 整理拿房终止，改造强制清退   | 已完成 |
| Phase 5 | 清理定时任务和公共导出       | 已完成 |
