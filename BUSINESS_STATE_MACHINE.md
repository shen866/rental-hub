# 业务状态机与事务闭环规范

> 配套图解：[业务状态与事务流程图](BUSINESS_STATE_FLOWS.md)。

> 目标：状态只能由明确的业务事实驱动；每次迁移要么把聚合及跨实体副作用全部提交，要么全部回滚。终态不是删除历史，而是禁止不相容的新动作，并提供显式纠错路径。

## 1. 全局不变量

1. **状态迁移原子化**：`UPDATE ... WHERE id = :id AND status IN (:allowed)`，检查 `affected=1`；或先在事务内 `SELECT ... FOR UPDATE`，再基于锁后的当前状态判断。禁止基于事务外旧快照按 ID 覆盖状态。
2. **唯一写入口**：实体状态只能由所属域的生命周期/写入服务修改。跨域写入留在公开流程的同一 `EntityManager` 事务中。
3. **派生状态不手改**：账单、应付、押金状态由费用项和资金流水重算；除 `VOID`、`UNVERIFIED`、`WRITTEN_OFF` 等明确冻结/处置状态外，不得脱离金额事实单独赋值。
4. **补偿必须对称**：退租/退房作废必须同时恢复验收单、结算单、结算账单、押金、合同、公寓和房间；任一实体不可恢复时，整笔事务回滚。
5. **终态拒绝不相容现金流**：已退付、扣减或结转的押金，禁止再退原收款或冲正原付款；纠错必须先撤销对应处置。
6. **请求幂等不等于状态正确**：`requestId`、唯一流水和任务步骤防重复之外，仍须用状态条件保证并发下不越态。
7. **锁顺序稳定**：资金流程为父租约/拿房合同 → 账单/应付 → 收付款流水；退租流程为验收单 → 父租约/拿房合同 → 房间 → 结算账单/资金。新路径不得反向加锁。
8. **后台任务可恢复**：每个持久化边界后崩溃都能通过重试或启动恢复到达 `SUCCEEDED/FAILED`；`FAILED` 重试和任务领取均须原子认领。
9. **前端不发明状态**：按钮仅展示当前状态的合法动作；后端仍是最终约束。所有可达非终态都必须有下一动作或明确的等待来源。

## 2. 房源与合同状态图

### 2.1 公寓 Apartment

- `DRAFT`：评估与草稿；可维护档案，不可出租。
- 签约与交付是**串行环节**：先完成合同签约/生效，再处理交付事实；不是二选一分支。
- 若签约时已确认实际交付，签约事务直接写入 `deliveredAt`，并同时完成 `DELIVERED` 公寓和 `VACANT` 房间迁移；只有尚未实际交付时才进入待交付/交付逾期，后续再确认。
- `DRAFT → PENDING_DELIVERY / DELIVERY_OVERDUE / DELIVERED`：拿房合同激活后，按约定交付日和实际交付事实计算。
- `PENDING_DELIVERY → DELIVERY_OVERDUE`：到约定交付日仍未交付，由定时任务驱动。
- `PENDING_DELIVERY / DELIVERY_OVERDUE → DELIVERED`：确认实际交付。
- `DELIVERED → TERMINATED`：当前拿房合同完成终止。
- `TERMINATED → DELIVERED / DELIVERY_OVERDUE`：仅终止结算作废且原拿房合同恢复时；恢复后重新计算，不允许长期停留 `TERMINATED`。

不变量：`RENTABLE` 仅 `DELIVERED`；`currentMasterLeaseId` 必须指向当前 `ACTIVE/EXPIRED/TERMINATING` 合同或为空。

### 2.2 房间 Room

- `PENDING_HANDOVER → VACANT`：公寓交付。
- `VACANT → RESERVED`：新签租约创建待首款记录。
- `RESERVED → OCCUPIED`：首期账单全额核销。
- `RESERVED → VACANT`：待首款租约作废或预定超时且无已收款。
- `VACANT → OCCUPIED`：仅历史迁入的在住占用。
- `OCCUPIED → PREPARING`：退租结算完成。
- `PREPARING → VACANT`：人工确认整备完成。
- `PREPARING → OCCUPIED`：退租结算作废且没有新租约占用。
- 非终态房间 `→ EXITED`：上游拿房合同终止。
- `EXITED → VACANT`：仅对应上游终止被完整作废；不得恢复已被其他流程使用的房间。

不变量：`PENDING_PAYMENT/ACTIVE/EXPIRED` 租约与房间占用必须一致；条件更新影响行数为 0 时不得继续提交父状态。

### 2.3 租约 Lease

- 新签：`→ PENDING_PAYMENT`；`DRAFT` 仅为历史兼容，不是新签入口。
- `PENDING_PAYMENT → ACTIVE`：仅首期周期账单全额核销。
- `PENDING_PAYMENT → VOID`：未发生首款核销，账单和房间预定同事务撤销。
- `ACTIVE → EXPIRED`：固定期限已过且未自动续租。
- `ACTIVE → ACTIVE(endDate=null)`：到期自动转为不定期，使用带状态/结束日条件的更新。
- `ACTIVE/EXPIRED → RENEWED`：续租接替，旧租约退出房间排他。
- `ACTIVE/EXPIRED → TERMINATING`：发起退租并创建唯一待结算验收单。
- `TERMINATING → TERMINATED / TERMINATED_EARLY`：结算完成，按退租日与结束日判定。
- `TERMINATING/TERMINATED/TERMINATED_EARLY → ACTIVE/EXPIRED`：仅结算作废，按当前结束日恢复。
- `TERMINATED/TERMINATED_EARLY → RENEWED`：换房事务中，原房间结算与新房间待首款租约同时提交。

不变量：`RENEWED` 后不得作废旧结算来复活旧租约；任何不可恢复状态必须使作废整笔失败。

### 2.4 拿房合同 MasterLease

- `DRAFT → ACTIVE`：到生效日、通过公寓排他、激活副作用一次且仅一次。
- `DRAFT → VOID`：草稿作废。
- `ACTIVE → EXPIRED`：到期任务，以 `ACTIVE` 为更新条件。
- `ACTIVE/EXPIRED → RENEWED`：续租接替。
- `ACTIVE/EXPIRED → TERMINATED`：普通退房事务。
- `ACTIVE/EXPIRED → TERMINATING`：创建强制清退任务。
- `TERMINATING → TERMINATED`：清退最终步骤完成。
- `TERMINATING/TERMINATED → ACTIVE/EXPIRED`：仅对应结算完整作废，且没有不相容现金流或新合同。

## 3. 验收与结算

- Checkout：`INSPECTED → SETTLED`；`INSPECTED/SETTLED → VOID`。
- Settlement：正常业务直接创建 `SETTLED`；`SETTLED → VOID`；`PENDING` 仅历史数据库兼容，不作为新业务入口。
- 同一租约最多一张 `INSPECTED` 验收单；同一合同的新验收不得与未退出排他的旧合同冲突。
- 作废不是单纯改两个单据状态：必须先锁定并验证完整可恢复性，再执行资金、押金、合同、公寓和房间的对称补偿。

## 4. 应收、应付与押金

### 4.1 应收 Bill

事实定义：

- `totalAmount = Σ items.amount`
- `settledAmount = openingPaidAmount + Σ(allocation.amount + allocation.discountAmount)`
- `confirmedAmount = Σ 已确认费用项`
- 有未确认项且非冻结状态：`PENDING`
- 无未确认项：`settledAmount > totalAmount` 时按金额方向进入 `REFUND_PENDING` 或退付处理；相等为 `PAID`；非零且不等为 `PARTIAL`；零为 `UNPAID`
- `VOID` 保持不变；`UNVERIFIED` 由迁入接续流程退出；`WRITTEN_OFF` 保留处置事实，追缴只改金额与审计，不伪造普通 `PAID` 终态。

合法动作：确认金额、补录/更正读数、单账单或租约级收款、退款、冲正、调整、核销、追缴、作废。租约级收款必须包含 `UNPAID/PARTIAL/PENDING/WRITTEN_OFF` 的可收余额。

### 4.2 应付 Expense

事实定义：

- `totalAmount = Σ items.amount`
- `paidAmount = openingPaidAmount + Σ disbursements.amount`
- 非 `VOID/PENDING` 时：`paidAmount > totalAmount → REFUND_PENDING`；`paidAmount >= totalAmount → PAID`；否则 `UNPAID`（部分付款不另设状态）。
- 期初已付不是当日现金流，但必须永久参与后续重算。

### 4.3 两侧押金 Deposit / LandlordDeposit

- 押金实收/实付只来自真实现金或明确的内部结转，不得包含账单减免。
- 金额由流水汇总：`paidAmount`、`deductedAmount`、`refundedAmount`。
- 处置合计达到实收/实付时进入 `DEDUCTED`（有扣减优先）或 `REFUNDED`；未收足为 `PARTIAL`，收足为 `PAID`，零为 `UNPAID`。
- 原收款退款、原收款冲正、原付款冲正都必须先检查关联押金没有退付、扣减或结转。
- 退租作废使用关联验收单的负向流水恢复原押金；重复作废由验收单行锁和状态条件拦截。

## 5. 工单 WorkOrder

- `REPORTED → ASSIGNED`：原子派单。
- `ASSIGNED → COMPLETED`：行锁内完工；费用归属与生成的应收/应付同事务。
- `REPORTED/ASSIGNED → CANCELLED`：未完工取消，不产生费用。
- `COMPLETED/CANCELLED` 为终态；错误完工费用通过对应账单/应付的纠错流程处理，不把工单回退后重复出账。

## 6. 后台任务与事件

### 6.1 强制清退 Task / Step

- Task：`PENDING → RUNNING → SUCCEEDED/FAILED`；`FAILED → PENDING` 仅原子认领成功者；启动恢复 `RUNNING → PENDING` 仅在单执行器或具备 fencing 的部署语义下使用。
- Step：`PENDING/RUNNING/FAILED → RUNNING → SUCCEEDED/FAILED/SKIPPED`；成功步骤重试跳过业务副作用。
- 最终步骤已 `SUCCEEDED/SKIPPED` 而主任务未成功时，恢复流程仍须幂等写主任务 `SUCCEEDED`。
- 租约步骤把 `TERMINATED/TERMINATED_EARLY` 都视为已完成，并恢复既有验收单关联。

### 6.2 Outbox

- `PENDING → DISPATCHED`；失败且未达上限保持 `PENDING`；达到上限为 `FAILED`。
- `FAILED → PENDING` 只能通过受权限控制、留审计的人工重放；重放开启新的 attempts 预算并保留最近错误，操作审计记录重放事实，不得只能直接改库。

### 6.3 迁入批次 ImportBatch

- 当前业务：`PENDING → COMPLETED`；校验失败保持 `PENDING`。
- 最新校验错误必须实际持久化；业务导入失败仍整批回滚。
- `FAILED` 仅为存量记录，不作为新批次迁移入口。

## 7. 事务实施清单

| 编号 | 公开事务                    | 必须同时成立的结果                                                 |
| ---- | --------------------------- | ------------------------------------------------------------------ |
| T01  | 新签/续租/换房              | 合同状态、房间占用、首期账单、押金结转、事件一次提交               |
| T02  | 首期及后续收款              | 请求幂等、账单金额状态、押金真实现金、待首款激活、房间占用一次提交 |
| T03  | 收款退款/冲正、付款冲正     | 原流水留痕、负向流水、账单重算、押金未处置守卫一次提交             |
| T04  | 租客退租结算                | 验收、结算账单、现场收退、押金、租约终态、房间整备一次提交         |
| T05  | 退租/退房作废               | 所有单据、资金补偿、合同、公寓、房间完整恢复或全部回滚             |
| T06  | 拿房激活/到期/续租/终止     | 状态条件、公寓指针与状态、排他、押金和应付一次提交                 |
| T07  | 工单派单/完工/取消          | 原子状态迁移；完工与费用归属一次提交，取消无费用副作用             |
| T08  | 强制清退领取/步骤/重试/恢复 | 原子认领、步骤幂等、主任务最终状态可收敛                           |
| T09  | Outbox 投递/人工重放        | 状态、次数、错误和审计留痕；耗尽后可恢复                           |

## 8. 强制回归场景

每个状态至少覆盖：合法迁移、非法前置状态、重复请求、并发双请求。每个补偿事务至少覆盖：正常补偿、已有现金流拒绝、后续新租约/新合同占用拒绝、任一条件更新失败时全回滚。后台任务使用故障注入覆盖每个“业务已提交、进度未提交”的边界。

财务额外覆盖：期初部分已付后继续付款、读数更正和合同级分摊；押金独立/合并账单中的现金与减免；押金退付/扣减/结转后所有原资金入口均被拒绝；连续两次 `PARTIAL` 后到达 `PAID`。
