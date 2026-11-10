# 业务状态与事务流程图

> 基于当前代码与《业务状态机与事务闭环规范》绘制。使用 Mermaid，可在支持 Mermaid 的 Markdown 编辑器中直接渲染。
>
> - 实线迁移表示业务动作、定时任务或补偿事实。
> - 标为“派生”的状态由金额、读数或流水重算，不允许脱离事实手改。
> - `VOID / RENEWED / COMPLETED / CANCELLED / SUCCEEDED / DISPATCHED` 等终态只保留历史；是否存在纠错出口以图中补偿边为准。

## 1. 总业务闭环

```mermaid
flowchart LR
  A[公寓评估 DRAFT] --> B[拿房合同 DRAFT]
  B --> C{到生效日}
  C -->|激活| D[拿房合同 ACTIVE]
  D --> E[进入交付环节<br/>签约后再处理交付事实]
  E -->|签约当前已确认交付| G[同一签约事务直接完成<br/>公寓 DELIVERED<br/>房间 VACANT]
  E -->|尚未实际交付| F[按约定日期进入<br/>待交付 / 交付逾期]
  F -->|后续确认实际交付| G
  G --> H[新签租约<br/>PENDING_PAYMENT + RESERVED]
  H --> I{首期账单是否结清}
  I -->|部分/未收| H
  I -->|全额核销| J[租约 ACTIVE<br/>房间 OCCUPIED]
  J --> K[周期出账 / 抄表 / 收款]
  K --> J
  J --> L{租约结束或主动办理}
  L -->|续租| M[旧租约 RENEWED<br/>新租约 PENDING_PAYMENT]
  M --> H
  L -->|换房| N[原房结算 + 目标房待首款<br/>同一事务]
  N --> H
  L -->|退租| O[租约 TERMINATING<br/>验收单 INSPECTED]
  O --> P[现场结算完成<br/>TERMINATED / TERMINATED_EARLY]
  P --> Q[房间 PREPARING]
  Q -->|完成整备| G
  O -->|作废退租| J
  P -->|无阻碍作废并补偿| J
  D --> R{上游合同结束}
  R -->|续租| S[旧拿房合同 RENEWED<br/>新合同 ACTIVE]
  S --> D
  R -->|普通退房| T[拿房合同 TERMINATED<br/>公寓 TERMINATED<br/>房间 EXITED]
  R -->|强制清退| U[TERMINATING + 清退任务]
  U --> T
  T -->|无阻碍作废并补偿| D
```

## 2. 实体状态图

### 2.1 公寓 Apartment

```mermaid
stateDiagram-v2
  [*] --> DRAFT: 创建公寓/评估
  DRAFT --> PENDING_DELIVERY: 合同激活且交付日在未来
  DRAFT --> DELIVERY_OVERDUE: 合同激活且已到交付日
  DRAFT --> DELIVERED: 签约即交付
  PENDING_DELIVERY --> DELIVERY_OVERDUE: 到交付日仍未交付
  PENDING_DELIVERY --> DELIVERED: 确认实际交付
  DELIVERY_OVERDUE --> DELIVERED: 确认实际交付
  DELIVERED --> TERMINATED: 当前拿房合同终止
  TERMINATED --> DELIVERED: 退房作废且已有实际交付
  TERMINATED --> DELIVERY_OVERDUE: 退房作废且已到交付日
  TERMINATED --> PENDING_DELIVERY: 退房作废且交付日在未来

  DRAFT: DRAFT 草稿/评估，不可出租
  PENDING_DELIVERY: PENDING_DELIVERY 待交付
  DELIVERY_OVERDUE: DELIVERY_OVERDUE 交付逾期
  DELIVERED: DELIVERED 已交付，可出租
  TERMINATED: TERMINATED 已解约；仅补偿可恢复
```

### 2.2 房间 Room

```mermaid
stateDiagram-v2
  [*] --> PENDING_HANDOVER: 未交付公寓下创建
  [*] --> VACANT: 已交付/迁入创建
  PENDING_HANDOVER --> VACANT: 公寓交付
  VACANT --> RESERVED: 新签待首款租约
  RESERVED --> OCCUPIED: 首期款全部核销
  RESERVED --> VACANT: 无净收款时作废/预定超时
  VACANT --> OCCUPIED: 历史迁入直接建立在住
  OCCUPIED --> PREPARING: 退租结算完成
  PREPARING --> VACANT: 人工确认整备完成
  PREPARING --> OCCUPIED: 退租作废且未发生后续占用
  PENDING_HANDOVER --> EXITED: 上游终止
  VACANT --> EXITED: 上游终止
  RESERVED --> EXITED: 上游强制清退
  OCCUPIED --> EXITED: 上游终止/清退完成
  PREPARING --> EXITED: 上游终止
  EXITED --> VACANT: 上游退房完整作废

  PENDING_HANDOVER: PENDING_HANDOVER 待收房
  VACANT: VACANT 可出租
  RESERVED: RESERVED 已预定
  OCCUPIED: OCCUPIED 在租
  PREPARING: PREPARING 退租整备中
  EXITED: EXITED 已退出；仅补偿可恢复
```

### 2.3 租约 Lease

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT: 新签/续租/换房生成
  [*] --> DRAFT: 仅历史兼容
  DRAFT --> VOID: 历史草稿作废
  PENDING_PAYMENT --> ACTIVE: 首期周期账单全额核销
  PENDING_PAYMENT --> VOID: 无净首款时作废/预定超时
  ACTIVE --> EXPIRED: 到期且关闭自动续租
  ACTIVE --> ACTIVE: 到期自动转为不定期 endDate=null
  ACTIVE --> RENEWED: 普通续租接替
  EXPIRED --> RENEWED: 到期租约续租接替
  ACTIVE --> TERMINATING: 发起退租
  EXPIRED --> TERMINATING: 到期未退后发起退租
  TERMINATING --> TERMINATED: 到期/到期后结算完成
  TERMINATING --> TERMINATED_EARLY: 结束日前结算完成
  TERMINATING --> ACTIVE: 未结算退租作废且未过期
  TERMINATING --> EXPIRED: 未结算退租作废且已过期
  TERMINATED --> ACTIVE: 结算作废且未过期
  TERMINATED --> EXPIRED: 结算作废且已过期
  TERMINATED_EARLY --> ACTIVE: 提前退租作废且未过期
  TERMINATED_EARLY --> EXPIRED: 提前退租作废且已过期
  TERMINATED --> RENEWED: 换房事务生成目标房租约
  TERMINATED_EARLY --> RENEWED: 提前换房事务生成目标房租约
  VOID --> [*]
  RENEWED --> [*]

  PENDING_PAYMENT: PENDING_PAYMENT 待首款，占用预定
  ACTIVE: ACTIVE 履约中/不定期
  EXPIRED: EXPIRED 已到期但仍占用
  TERMINATING: TERMINATING 退租中，停止周期出账
  TERMINATED: TERMINATED 正常终止，可补偿或换房
  TERMINATED_EARLY: TERMINATED_EARLY 提前终止，可补偿或换房
  VOID: VOID 已作废终态
  RENEWED: RENEWED 已被新租约接替终态
```

### 2.4 拿房合同 MasterLease

```mermaid
stateDiagram-v2
  [*] --> DRAFT: 草稿签约
  [*] --> ACTIVE: 直接生效签约
  DRAFT --> ACTIVE: 到生效日且排他/副作用成功
  DRAFT --> VOID: 草稿作废
  ACTIVE --> EXPIRED: 到期任务
  ACTIVE --> RENEWED: 续租接替
  EXPIRED --> RENEWED: 到期后续租接替
  ACTIVE --> TERMINATED: 普通退房完成
  EXPIRED --> TERMINATED: 到期合同普通退房
  ACTIVE --> TERMINATING: 创建强制清退任务
  EXPIRED --> TERMINATING: 到期合同强制清退
  TERMINATING --> TERMINATED: 清退最终步骤完成
  TERMINATING --> ACTIVE: 清退/退房完整作废且未过期
  TERMINATING --> EXPIRED: 作废且已过期
  TERMINATED --> ACTIVE: 无阻碍退房作废且未过期
  TERMINATED --> EXPIRED: 无阻碍退房作废且已过期
  VOID --> [*]
  RENEWED --> [*]

  DRAFT: DRAFT 草稿，不占用公寓
  ACTIVE: ACTIVE 生效中
  EXPIRED: EXPIRED 已到期但仍占用
  TERMINATING: TERMINATING 清退中，仍占用但停止周期出账
  TERMINATED: TERMINATED 已终止，可严格补偿
  VOID: VOID 已作废终态
  RENEWED: RENEWED 已被新合同接替终态
```

### 2.5 验收单 Checkout

```mermaid
stateDiagram-v2
  [*] --> INSPECTED: 发起退租/退房即已验收
  INSPECTED --> SETTLED: 办理结算成功
  INSPECTED --> VOID: 取消未结算退租
  SETTLED --> VOID: 结算作废且完整补偿成功
  VOID --> [*]

  INSPECTED: INSPECTED 已验收/待结算
  SETTLED: SETTLED 已结算
  VOID: VOID 已作废终态
```

### 2.6 结算单 Settlement

```mermaid
stateDiagram-v2
  [*] --> SETTLED: 结算事务创建只读快照
  [*] --> PENDING: 仅历史数据兼容
  SETTLED --> VOID: 对应验收单作废
  VOID --> [*]
  PENDING --> [*]: 历史记录，无现行办理入口

  SETTLED: SETTLED 已结算快照
  VOID: VOID 已作废快照
  PENDING: PENDING 历史待结算，不是新业务入口
```

### 2.7 应收账单 Bill

> `UNPAID / PARTIAL / PENDING / REFUND_PENDING / PAID` 主要由费用项、期初已收与核销流水派生。负额结算单在尚未退完时保持 `UNPAID`，退付完成进入 `PAID`。

```mermaid
stateDiagram-v2
  [*] --> UNPAID: 新建已确认应收
  [*] --> PENDING: 水电金额待确认
  [*] --> UNVERIFIED: 历史期初已收待核实
  UNVERIFIED --> UNPAID: 迁入接续确认且未结清
  UNVERIFIED --> PARTIAL: 核实后仍有部分余额
  UNVERIFIED --> PAID: 核实后已结清
  PENDING --> UNPAID: 补齐读数且未收
  PENDING --> PARTIAL: 已收部分且仍有待确认项时保持/补齐后派生
  PENDING --> PAID: 金额确认且核销足额
  UNPAID --> PARTIAL: 部分收款/部分减免
  UNPAID --> PAID: 全额核销
  UNPAID --> REFUND_PENDING: 实收超过应收
  UNPAID --> WRITTEN_OFF: 确认无法收回并核销
  UNPAID --> VOID: 无净收款或已完整冲正
  PENDING --> VOID: 无净收款且允许撤销
  PARTIAL --> PAID: 补足余款
  PARTIAL --> REFUND_PENDING: 调整后超收
  PARTIAL --> UNPAID: 收款全额退款/冲正
  PAID --> PARTIAL: 退款/调减后仍有部分核销
  PAID --> UNPAID: 退款/冲正后核销归零
  PAID --> REFUND_PENDING: 调减或追加收款导致超收
  PAID --> VOID: 仅零额已结清账单
  REFUND_PENDING --> PAID: 退款/纠正后恰好结清
  REFUND_PENDING --> PARTIAL: 退款后仍部分核销
  REFUND_PENDING --> UNPAID: 退款后核销归零
  WRITTEN_OFF --> WRITTEN_OFF: 追缴/冲正只改金额与审计，保留处置事实
  VOID --> [*]

  UNVERIFIED: UNVERIFIED 期初金额待核实
  UNPAID: UNPAID 待收/负额待退付
  PARTIAL: PARTIAL 部分收讫
  PENDING: PENDING 待抄表/金额未齐
  REFUND_PENDING: REFUND_PENDING 超收待退
  PAID: PAID 已结清
  WRITTEN_OFF: WRITTEN_OFF 已核销，允许追缴
  VOID: VOID 已作废终态
```

### 2.8 应付 Expense

> 部分付款不另设枚举，仍为 `UNPAID`。`paidAmount = openingPaidAmount + Σ disbursements.amount`。

```mermaid
stateDiagram-v2
  [*] --> UNPAID: 新建/期初未结应付
  [*] --> PENDING: 总表水电数据未齐
  PENDING --> UNPAID: 补录读数或房东账单
  PENDING --> PAID: 数据补齐且净付款足额
  UNPAID --> PAID: 付款达到应付
  UNPAID --> REFUND_PENDING: 付款超过应付
  UNPAID --> VOID: 无净付款或完整冲正
  PENDING --> VOID: 无净付款且允许撤销
  PAID --> UNPAID: 冲正/调整后未付足
  PAID --> REFUND_PENDING: 调减或追加付款导致多付
  PAID --> VOID: 仅零额已结清应付
  REFUND_PENDING --> PAID: 追回多付后恰好结清
  REFUND_PENDING --> UNPAID: 追回/纠正后仍未付足
  VOID --> [*]

  UNPAID: UNPAID 待付/部分付款
  PENDING: PENDING 待总表数据
  REFUND_PENDING: REFUND_PENDING 多付待追回
  PAID: PAID 已结清
  VOID: VOID 已作废终态
```

### 2.9 租客押金与房东押金

> 两侧共用同一状态判定；租客侧流水为 `CHARGE/REFUND/DEDUCT`，房东侧为 `PAY/RECOVER/DEDUCT`。状态由流水派生，减免不计押金实收。

```mermaid
stateDiagram-v2
  [*] --> UNPAID: 创建押金台账
  UNPAID --> PARTIAL: 现金/结转未达应收或应付押金
  UNPAID --> PAID: 一次足额收取/支付
  PARTIAL --> PAID: 补足押金
  PARTIAL --> UNPAID: 未处置收款/付款完整冲回
  PAID --> UNPAID: 未处置收款/付款完整冲回
  UNPAID --> REFUNDED: 存在实收时全额退付/回收
  PARTIAL --> REFUNDED: 已收部分全部退付/回收
  PAID --> REFUNDED: 全额退付/回收且无扣减
  UNPAID --> DEDUCTED: 存在实收且处置完成并含扣减/结转
  PARTIAL --> DEDUCTED: 已收部分处置完成且含扣减/结转
  PAID --> DEDUCTED: 处置完成且含扣减/结转
  REFUNDED --> UNPAID: 验收作废负冲且实收归零
  REFUNDED --> PARTIAL: 补偿后实收未足
  REFUNDED --> PAID: 补偿后恢复可用且已足额
  DEDUCTED --> UNPAID: 处置负冲且实收归零
  DEDUCTED --> PARTIAL: 处置负冲后实收未足
  DEDUCTED --> PAID: 处置负冲后实收足额

  UNPAID: UNPAID 未收/未付
  PARTIAL: PARTIAL 部分收付
  PAID: PAID 已收足/已付足且未完全处置
  REFUNDED: REFUNDED 已全额退付/回收
  DEDUCTED: DEDUCTED 已扣减或结转，优先级高于 REFUNDED
```

### 2.10 工单 WorkOrder

```mermaid
stateDiagram-v2
  [*] --> REPORTED: 登记且未指定执行人
  [*] --> ASSIGNED: 登记时已指定执行人
  REPORTED --> ASSIGNED: 原子派单
  REPORTED --> CANCELLED: 取消待派单
  ASSIGNED --> CANCELLED: 取消待完工
  ASSIGNED --> COMPLETED: 完工与费用归属同事务
  COMPLETED --> [*]
  CANCELLED --> [*]

  REPORTED: REPORTED 待派单
  ASSIGNED: ASSIGNED 待完工
  COMPLETED: COMPLETED 已完工终态，费用走账单纠错
  CANCELLED: CANCELLED 已取消终态，无费用副作用
```

### 2.11 强制清退主任务 Task

```mermaid
stateDiagram-v2
  [*] --> PENDING: 受理并保存请求快照
  PENDING --> RUNNING: 原子领取
  RUNNING --> SUCCEEDED: 全部步骤及主任务收尾完成
  RUNNING --> FAILED: 任一步失败并保留现场
  RUNNING --> PENDING: 单执行器启动恢复中断任务
  FAILED --> PENDING: 条件更新认领成功后重试
  SUCCEEDED --> [*]

  PENDING: PENDING 待执行
  RUNNING: RUNNING 执行中
  FAILED: FAILED 失败，可从成功步骤后续跑
  SUCCEEDED: SUCCEEDED 已完成终态
```

### 2.12 强制清退步骤 Step

```mermaid
stateDiagram-v2
  [*] --> PENDING: 按租约/主合同创建稳定 stepKey
  PENDING --> RUNNING: 执行步骤
  FAILED --> RUNNING: 主任务重试
  RUNNING --> SUCCEEDED: 业务步骤与 checkoutId 落库
  RUNNING --> FAILED: 业务失败
  PENDING --> SKIPPED: 对象已无需处理
  RUNNING --> SKIPPED: 对象已无需处理
  FAILED --> SKIPPED: 重试时对象已无需处理
  SUCCEEDED --> [*]
  SKIPPED --> [*]

  PENDING: PENDING 待执行
  RUNNING: RUNNING 执行中
  FAILED: FAILED 失败待主任务重试
  SUCCEEDED: SUCCEEDED 成功终态，重试跳过副作用
  SKIPPED: SKIPPED 不适用/已无需处理
```

### 2.13 Outbox 事件

```mermaid
stateDiagram-v2
  [*] --> PENDING: 与业务变更同事务写入
  PENDING --> DISPATCHED: 进程内消费者全部成功
  PENDING --> PENDING: 失败且 attempts 未达上限
  PENDING --> FAILED: 失败达到 5 次
  FAILED --> PENDING: 授权人工重放并重置本轮预算
  DISPATCHED --> [*]

  PENDING: PENDING 待投递/待自动重试
  FAILED: FAILED 重试耗尽，等待人工恢复
  DISPATCHED: DISPATCHED 已投递终态
```

### 2.14 迁入批次 ImportBatch

```mermaid
stateDiagram-v2
  [*] --> PENDING: 上传/编辑迁入批次
  PENDING --> PENDING: 校验失败，保存最新错误后继续修改
  PENDING --> COMPLETED: 全部校验与业务落地一次事务成功
  [*] --> FAILED: 仅存量历史状态
  COMPLETED --> [*]
  FAILED --> [*]: 历史记录，无现行重试入口

  PENDING: PENDING 待提交，可编辑
  COMPLETED: COMPLETED 已迁入终态
  FAILED: FAILED 历史失败记录
```

### 2.15 迁入租约接续 ImportHandover

```mermaid
stateDiagram-v2
  [*] --> MANAGED: 现行迁入完成并直接纳入经营
  [*] --> STAGED: 历史隔离数据，仅在迁入模块可见
  MANAGED --> MANAGED: 收款/退租前持续检查收费和押金接续事实

  STAGED: STAGED 历史待接续，不参与正常经营
  MANAGED: MANAGED 已纳入经营；仍须满足 rentFrom/押金/读数完整性
```

### 2.16 抄表任务 MeterReadingTask

> 任务状态由“初始读数、当前月读数、出账日、读数是否倒退”派生，不落独立任务表。

```mermaid
stateDiagram-v2
  [*] --> MISSING_INITIAL: 缺初始读数
  [*] --> PENDING: 本月待抄且未到出账日
  [*] --> OVERDUE: 到出账日仍未抄齐
  [*] --> INVALID: 读数齐全但本期小于上期
  [*] --> READ: 本月读数齐全且有效
  MISSING_INITIAL --> PENDING: 补齐初始读数，本月仍待抄
  MISSING_INITIAL --> OVERDUE: 补齐初始读数但本月已逾期
  MISSING_INITIAL --> READ: 补齐后本月读数也齐全
  PENDING --> OVERDUE: 到出账日仍未抄齐
  PENDING --> INVALID: 新读数发生倒退
  OVERDUE --> INVALID: 新读数发生倒退
  PENDING --> READ: 抄录完成
  OVERDUE --> READ: 补抄完成
  INVALID --> READ: 更正读数并恢复有效
  READ --> PENDING: 进入下一应抄月份

  MISSING_INITIAL: MISSING_INITIAL 缺初始读数，最高优先级
  OVERDUE: OVERDUE 抄表逾期
  INVALID: INVALID 读数异常，需更正
  PENDING: PENDING 待抄表
  READ: READ 本月已抄
```

### 2.17 账单费用项确认 AmountConfirmation

```mermaid
stateDiagram-v2
  [*] --> CONFIRMED: 普通费用/读数齐全
  [*] --> MISSING_READING: 缺水电读数
  MISSING_READING --> INVALID_READING: 读数齐全但倒退
  CONFIRMED --> INVALID_READING: 更正/重算后发现倒退
  MISSING_READING --> CONFIRMED: 补录并重算成功
  INVALID_READING --> CONFIRMED: 更正读数并重算成功
  MISSING_READING --> CONFIRMED: 退租尾期水电兜底，记录 superseded 原因
  INVALID_READING --> CONFIRMED: 退租尾期水电兜底，记录 superseded 原因
  CONFIRMED --> MISSING_READING: 对应退租作废，恢复待抄表

  CONFIRMED: CONFIRMED 金额已确认
  MISSING_READING: MISSING_READING 缺读数
  INVALID_READING: INVALID_READING 读数异常
```

### 2.18 出账执行记录 BillingAttempt

> 该记录没有状态枚举，以 `error / resolvedAt` 表达“未完成、失败、已完成”。成功会同时解决同目标、同侧且不晚于本日的历史未完成记录。

```mermaid
flowchart TD
  A[开始某租约/合同出账] --> B[保存 Attempt<br/>resolvedAt=null<br/>error=任务未完成]
  B --> C{幂等生成是否成功}
  C -->|是| D[保存 generatedIds<br/>error=null<br/>resolvedAt=完成时间]
  D --> E[解决同目标此前未完成 Attempt]
  C -->|否| F[保存真实 error<br/>resolvedAt 保持 null]
  F --> G[出现在出账失败列表]
  G -->|定时补跑或人工重试| A
  D --> H([完成])
```

## 3. 端到端事务流程

### 3.1 拿房签约、激活与交付

```mermaid
flowchart TD
  A[确认合同条款] --> B[签约并激活拿房合同]
  B --> C[写 Apartment.currentMasterLeaseId]
  C --> D{押金是否大于 0}
  D -->|是| E[创建房东押金与押金应付]
  D -->|否| F[跳过押金]
  E --> G[生成截至当前的应付]
  F --> G
  G --> H[进入交付环节<br/>签约完成后处理交付事实]
  H --> I{签约当前是否已确认实际交付}
  I -->|是| J[同一签约事务写 deliveredAt<br/>公寓 DELIVERED<br/>待收房房间 VACANT]
  I -->|否| K[按约定交付日进入<br/>PENDING_DELIVERY 或 DELIVERY_OVERDUE<br/>房间 PENDING_HANDOVER]
  K -->|后续实际交付| L[开启交付确认事务<br/>锁合同与公寓并重检]
  L --> M[写 deliveredAt<br/>公寓 DELIVERED<br/>待收房房间 VACANT]
  J --> N([提交并返回最终状态])
  M --> N
```

> 此处“签约当前已交付”指实际交付事实已在签约时确认并写入 `deliveredAt`；仅有未来约定交付日不会提前把公寓置为已交付。

### 3.2 租客新签与首款激活

```mermaid
flowchart TD
  A[提交新签] --> B[校验房间 VACANT、公寓可租、租期与定价]
  B --> C[开启事务并锁上游拿房合同]
  C --> D[创建租约 PENDING_PAYMENT]
  D --> E[锁房间并迁移 VACANT→RESERVED]
  E --> F[保存初始水电读数]
  F --> G[生成首期账单/押金条目/Outbox]
  G --> H([提交：待首款])
  H --> I[登记收款 requestId]
  I --> J[锁租约→账单→流水]
  J --> K[保存收款与核销明细]
  K --> L[重算账单与押金真实现金]
  L --> M{首期周期账单是否 PAID}
  M -->|否| N([保持 PENDING_PAYMENT/RESERVED<br/>可继续收款])
  M -->|是| O[锁后迁移租约 ACTIVE<br/>房间 OCCUPIED]
  O --> P([同一事务提交并记录激活事件])
  H -->|无净首款且作废/超时| Q[账单 VOID<br/>租约 VOID<br/>房间 VACANT]
```

### 3.3 周期出账与抄表

```mermaid
flowchart TD
  A[定时/手动触发出账] --> B[逐租约或拿房合同建立 Attempt]
  B --> C{是否仍参与周期出账}
  C -->|DRAFT/TERMINATING/终态等| D[跳过]
  C -->|是| E[按出账游标和账期生成费用项]
  E --> F{水电读数是否齐全有效}
  F -->|缺读数| G[条目 MISSING_READING<br/>账单 PENDING]
  F -->|倒退| H[条目 INVALID_READING<br/>任务 INVALID]
  F -->|正常| I[金额 CONFIRMED<br/>转 UNPAID/PAID 等派生状态]
  G -->|补录| I
  H -->|更正| I
  E --> J{写库是否成功}
  J -->|是| K[Attempt resolved]
  J -->|否| L[保留失败 Attempt<br/>等待补跑/人工重试]
```

### 3.4 收款、退款与冲正

```mermaid
flowchart TD
  A[收款请求] --> B{requestId/transactionId 是否已处理}
  B -->|是且载荷一致| C[返回原处理结果]
  B -->|否| D[锁父租约并原子占位]
  D --> E[选择 UNPAID/PARTIAL/PENDING/WRITTEN_OFF 可收余额]
  E --> F[保存 Payment + Allocation]
  F --> G[重算 Bill 状态与押金现金]
  G --> H{是否形成超收}
  H -->|否| I([UNPAID/PARTIAL/PAID])
  H -->|是| J[REFUND_PENDING<br/>保留未分配余额/退款义务]
  J --> K{退付类型}
  K -->|普通收款退款| L[关联原 Payment<br/>写 PaymentRefund 与负 Allocation]
  K -->|负额退租结算| M[写负 Payment 与负 Allocation]
  L --> N[重算账单]
  M --> N
  A -->|整笔冲正且无实际退款/押金处置| O[写等额负 Payment<br/>原流水标 reversedAt]
  O --> N
  N --> P([派生到 UNPAID/PARTIAL/PAID 等状态])
```

### 3.5 付款、追回与冲正

```mermaid
flowchart TD
  A[付款请求] --> B[锁拿房合同与 Expense]
  B --> C{PENDING/PAID/VOID 或超额}
  C -->|是| D[拒绝]
  C -->|否| E[保存 Disbursement]
  E --> F[按 openingPaidAmount + 流水重算]
  F --> G{paid 与 total 的关系}
  G -->|小于| H[UNPAID]
  G -->|等于| I[PAID]
  G -->|大于| J[REFUND_PENDING]
  J --> K[登记负 Disbursement 追回]
  K --> F
  E -->|原付款冲正| L{押金应付是否已 RECOVER/DEDUCT}
  L -->|是| M[拒绝，先撤销押金处置]
  L -->|否| N[写负 Disbursement<br/>原流水标 reversedAt]
  N --> F
```

### 3.6 普通续租

```mermaid
flowchart TD
  A[旧租约 ACTIVE/EXPIRED] --> B[计算衔接开始日=旧结束日次日]
  B --> C[校验上游合同覆盖与目标条款]
  C --> D[开启事务：锁上游合同→锁旧租约]
  D --> E{锁后状态是否仍允许续租}
  E -->|否| F[拒绝且不产生副作用]
  E -->|是| G[旧租约条件迁移 RENEWED]
  G --> H[新租约 PENDING_PAYMENT]
  H --> I[旧押金可用额 DEDUCT 转出<br/>新押金 CHARGE 转入]
  I --> J[生成新租约首期账单]
  J --> K([提交后走首款激活流程])
```

### 3.7 换房

```mermaid
flowchart TD
  A[提交目标房/新租期/原房结算] --> B[开启事务]
  B --> C[读取目标房并锁目标上游合同]
  C --> D[锁旧租约并校验 ACTIVE/EXPIRED]
  D --> E[原房验收与现场结算<br/>deferDepositRefund=true]
  E --> F[原租约 TERMINATED/TERMINATED_EARLY<br/>原房 PREPARING]
  F --> G[锁后再次校验旧租约终止态]
  G --> H[旧租约→RENEWED<br/>目标房 VACANT→RESERVED]
  H --> I[押金内部结转而非退付]
  I --> J[目标房新租约 PENDING_PAYMENT<br/>生成首期账单]
  J --> K{任一步是否失败}
  K -->|是| L[全部回滚：旧租约/原房/目标房/押金均不变]
  K -->|否| M([提交并进入目标房首款流程])
```

### 3.8 两阶段退租与作废补偿

```mermaid
flowchart TD
  A[租约 ACTIVE/EXPIRED] --> B[锁租约并确认无 INSPECTED 单]
  B --> C[创建 Checkout INSPECTED<br/>租约 TERMINATING]
  C --> D[录入定损/终表/租金模式/收退方式]
  D --> E[锁 Checkout→Lease]
  E --> F{历史周期账单是否结清}
  F -->|否| G[拒绝并保留待结算]
  F -->|是| H[生成退租轧差账单与押金退付]
  H --> I{本次净额}
  I -->|正| J[现场足额收款]
  I -->|负| K[登记足额退付]
  I -->|零| L[无需收退]
  J --> M[Checkout/Settlement SETTLED]
  K --> M
  L --> M
  M --> N[租约 TERMINATED/TERMINATED_EARLY<br/>房间 PREPARING]
  C -->|取消未结算退租| O[恢复 ACTIVE/EXPIRED<br/>Checkout VOID]
  N -->|申请作废| P{合同/房间/资金是否均可恢复}
  P -->|否| Q[整笔回滚，保留原终态]
  P -->|是| R[恢复租约与房间<br/>补偿账单/押金<br/>Settlement/Checkout VOID]
```

### 3.9 拿房合同普通退房

```mermaid
flowchart TD
  A[ACTIVE/EXPIRED 拿房合同] --> B[开启事务并锁合同]
  B --> C{锁后状态是否允许退房}
  C -->|否| D[拒绝，防并发重复退房]
  C -->|是| E{是否仍有占用租约<br/>含待首款/退租中}
  E -->|是| F[409 返回待处理租约]
  E -->|否| G[创建 Checkout INSPECTED]
  G --> H[生成截至退房的应付并可登记付款]
  H --> I[按验收结果清算房东押金]
  I --> J[创建 Settlement SETTLED<br/>Checkout 条件转 SETTLED]
  J --> K[合同 TERMINATED<br/>公寓 TERMINATED<br/>房间 EXITED]
  K --> L([提交并发布终止/结算事件])
  K -->|无不相容现金流时作废| M[恢复合同/公寓指针与状态<br/>恢复 EXITED→VACANT<br/>单据 VOID]
```

### 3.10 强制清退任务

```mermaid
flowchart TD
  A[提交强制清退] --> B[锁拿房合同]
  B --> C{已有 PENDING/RUNNING 任务}
  C -->|是| D[复用原任务]
  C -->|否且合同生效| E[合同 TERMINATING<br/>创建 Task PENDING 与请求快照]
  D --> F[原子领取 Task RUNNING]
  E --> F
  F --> G[首次保存租约步骤与主合同步骤<br/>重试复用 stepKey]
  G --> H{逐租约当前状态}
  H -->|PENDING_PAYMENT| I[FAILED：先作废预定再重试]
  H -->|TERMINATING| J[FAILED：先完成或作废退租]
  H -->|ACTIVE/EXPIRED| K[执行退租结算并保存 checkoutId]
  H -->|TERMINATED/EARLY| L[复用原 checkoutId]
  H -->|其他| M[SKIPPED]
  K --> N{还有租约步骤}
  L --> N
  M --> N
  N -->|是| H
  N -->|否| O[执行拿房合同终止]
  O --> P[最终 Step SUCCEEDED]
  P --> Q[主 Task SUCCEEDED]
  I --> R[FAILED→PENDING 原子重试]
  J --> R
  R --> G
  P -->|崩溃后主任务仍 RUNNING| S[启动恢复/重跑时识别最终 Step 已成功<br/>幂等补写主 Task SUCCEEDED]
```

### 3.11 工单完工与费用归属

```mermaid
flowchart TD
  A[登记工单] --> B{是否指定执行人}
  B -->|否| C[REPORTED]
  B -->|是| D[ASSIGNED]
  C -->|原子派单| D
  C -->|取消| E[CANCELLED]
  D -->|取消| E
  D --> F[完工事务并锁工单]
  F --> G{锁后是否 ASSIGNED}
  G -->|否| H[拒绝，不重复出账]
  G -->|是| I{费用承担方与金额}
  I -->|房东且 cost>0| J[创建手工应付]
  I -->|租客且 cost>0| K[校验生效租约并创建应收]
  I -->|cost=0| L[不生成费用]
  J --> M[工单 COMPLETED<br/>保存 expenseId]
  K --> N[工单 COMPLETED<br/>保存 billId]
  L --> O[工单 COMPLETED]
```

### 3.12 数据迁入

```mermaid
flowchart TD
  A[上传 Excel] --> B[创建 ImportBatch PENDING]
  B --> C[在线编辑/校验]
  C --> D{提交时最新校验是否通过}
  D -->|否| E[事务保存 errors/failedRows<br/>事务外返回 400]
  E --> B
  D -->|是| F[咨询锁 + 批次行锁]
  F --> G[创建/更新公寓、合同、租约、读数、期初应收应付与押金]
  G --> H{任一业务写入是否失败}
  H -->|是| I[整批业务回滚<br/>批次仍 PENDING]
  H -->|否| J[批次 COMPLETED<br/>保存逐行结果和警告]
  I --> B
```

### 3.13 Outbox 投递与人工恢复

```mermaid
flowchart TD
  A[业务事务] --> B[业务数据 + Outbox PENDING<br/>同时提交]
  B --> C[轮询/启动补投]
  C --> D[调用进程内总线并等待消费者]
  D --> E{消费结果}
  E -->|全部成功| F[DISPATCHED<br/>记录 dispatchedAt]
  E -->|失败且 attempts<5| G[PENDING<br/>记录错误并自动重试]
  E -->|失败达到 5 次| H[FAILED<br/>停止自动领取]
  H --> I{具备 outbox:replay 权限}
  I -->|是| J[条件更新 FAILED→PENDING<br/>重置本轮 attempts]
  J --> K[立即触发投递并写操作审计]
  K --> C
```

## 4. 阅读与落地索引

- 状态与事务不变量：见 `BUSINESS_STATE_MACHINE.md`。
- 数据库迁移：`apps/api/src/database/migrations/`。
- 真实 PostgreSQL 状态机回归：`apps/api/test/state-machine.e2e-spec.ts`。
- 移动端退租结算入口：`apps/mobile/src/pages/checkouts/CheckoutDetailPage.tsx`。
- 桌面端收款、整备与工单操作：`apps/web/src/desktop/pages/`。
