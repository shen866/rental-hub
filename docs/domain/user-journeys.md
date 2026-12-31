# 公寓经营用户故事与操作路径

依据[领域模型](model.md)、[客户端页面规范](../../apps/client/DESIGN-SYSTEM.md)、[路由](../../apps/client/src/App.tsx)和当前实现推导经营端故事。角色代表工作职责，同一人可以兼任，实际权限逐栋判断。范围从账号已登录开始，覆盖五个首页及相关经营任务。平台运维、账号安全和助手对话不在本次范围内。

故事编号用于关联[验收矩阵](../acceptance/cases.md)。测试依据见[覆盖分析](../acceptance/coverage.md)。预约带看入口的启用条件见[客户端配置](../../apps/client/README.md#启动与配置)。

## 用户故事与当前页面

每行从操作者目标出发，最后一列给出可观察的完成条件。编号对应下方流程。

| 编号 | 我想完成的工作                                         | 操作入口                                                                                                                                                                                                                                                  | 完成条件                                                                   |
| ---- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| S01  | 作为负责人，我要分配岗位并按组合看多栋业务，避免混账   | [公寓管理](../../apps/client/src/pages/apartments/ApartmentDetail.tsx) → 成员与岗位，另有[公寓组合](../../apps/client/src/pages/groups/GroupsPage.tsx)                                                                                                    | 查看单栋档案不切组合。两栋仅一栋有账单权限时只统计该栋，空组合显示空       |
| S02  | 作为店长，我要接管整栋、建房并确定何时可签约           | [拿房合同](../../apps/client/src/pages/master-leases/ContractDetail.tsx) → 确认接管，[房间管理](../../apps/client/src/pages/rooms/ManageRooms.tsx)                                                                                                        | 筹备期可建档，未接管、合同过期或有阻租工单时不能新签                       |
| S03  | 作为接手旧账的店长，我要核对台账再迁入                 | [数据迁移](../../apps/client/src/pages/imports/Migration.tsx) → 选栋、上传、匹配、核对                                                                                                                                                                    | 错行可定位并修正，确认后能核对导入结果和首个接续账期                       |
| S04  | 作为管家，我要从今日待办找到要处理的房间               | [工作台](../../apps/client/src/pages/dashboard/DashboardPage.tsx) → 待办 → [房源](../../apps/client/src/pages/rooms/RoomDetails.tsx)或租约                                                                                                                | 同一组合下待办数量与目标列表一致，办完刷新后移出待办                       |
| S05  | 作为招租员，我要登记意向并匹配房间、收定留房或直接签约 | [招租](../../apps/client/src/pages/leases/RecruitView.tsx) → [预订详情](../../apps/client/src/pages/leases/prospect/BookingDetails.tsx) → [签约核对](../../apps/client/src/pages/leases/SignLease.tsx)                                                    | 有效预订只能从原单签，定金只抵一次。主动取消退款与到期留存分别可追溯       |
| S06  | 作为管家，我要判断谁占房、是否到期、下一步办什么       | [房态](../../apps/client/src/pages/rooms/status.ts) → [租约详情](../../apps/client/src/pages/leases/LeaseHome.tsx) → [办理入住](../../apps/client/src/pages/leases/detail/MoveIn.tsx)                                                                     | 签约即占房，起租日决定履约阶段，交钥匙另记。预约与履约状态同时可见         |
| S07  | 作为管家，我要续租或更正条款并回查依据                 | [续租](../../apps/client/src/pages/leases/Renewal.tsx)、[变更](../../apps/client/src/pages/leases/Amendment.tsx)、[办理记录](../../apps/client/src/pages/leases/detail/LeaseHistory.tsx)                                                                  | 核对后生效，旧版本可查，查看记录再返回原租约                               |
| S08  | 作为抄表员，我要逐房或批量录入并处理异常               | [批量抄表](../../apps/client/src/pages/meter-readings/Batch.tsx) → [读数详情](../../apps/client/src/pages/meter-readings/ReadingSummary.tsx)                                                                                                              | 换表衔接旧终值与新起值，明确失败项可单独重试，结果未知先查记录             |
| S09  | 作为财务，我要收租、查押金并纠正误收                   | [账单](../../apps/client/src/pages/bills/BillsPage.tsx) → [收款](../../apps/client/src/pages/bills/Collection.tsx) → [原交易](../../apps/client/src/pages/bills/PaymentActions.tsx)，另有[押金台账](../../apps/client/src/pages/leases/DepositLedger.tsx) | 部分收款留余额，超收转预付。原款退款、误收冲正后余额与押金流水一致         |
| S10  | 作为维修负责人，我要限制出租、验收并交财务付款         | [维修工单](../../apps/client/src/pages/work-orders/Orders.tsx) → [应付与支出](../../apps/client/src/pages/expenses/ExpenseDetail.tsx)                                                                                                                     | 阻租工单完成后解除该限制，有费用验收只生成一张对应应付，超付可追回         |
| S11  | 作为财务，我要按拿房合同核对总表用量和房东水电应付     | 公寓档案、拿房合同或应付计划 → [公寓总表](../../apps/client/src/pages/expenses/UtilityMeter.tsx) → 水电应付                                                                                                                                               | 选栋、合同和期间后可查看起止数、用量和应付来源，缺读数时能补录             |
| S12  | 作为管家，我要预约或当场办理退房，结清后释放房间       | [租约详情](../../apps/client/src/pages/leases/LeaseDetails.tsx) → [退房结算](../../apps/client/src/pages/checkouts/Checkout.tsx)                                                                                                                          | 预约、取消均不释放房间。核对净额后只办结一次，符合条件才可作废恢复         |
| S13  | 作为管家，我要安排同栋换房，避免旧房先被释放           | [换房](../../apps/client/src/pages/leases/Transfer.tsx) → [交接](../../apps/client/src/pages/leases/TransferHandover.tsx) → 核对                                                                                                                          | 取消预约保留原占用。办结后原约和新约可互查，房租押金结转、钥匙押金单结     |
| S14  | 作为经营者，我要按月核对毛利、现金、空置和来源         | [经营月报](../../apps/client/src/pages/ledger/Ledger.tsx)与[收支流水](../../apps/client/src/pages/bills/Receipts.tsx)                                                                                                                                     | 毛利按账期，现金按发生月，押金单列。缺数不显示成零，长历史仍可查指定月份   |
| S15  | 作为负责人，我要续签拿房合同或整栋退出并保留旧账       | [拿房合同详情](../../apps/client/src/pages/master-leases/ContractDetail.tsx) → 续签或退出经营                                                                                                                                                             | 退出前明确影响，退出后释放所有在履占用，历史欠款、押金、预付款保留         |
| S16  | 作为有管理权限的经办人，我要清理误录公寓               | [公寓管理](../../apps/client/src/pages/apartments/ApartmentsPage.tsx) → [公寓数据管理](../../apps/client/src/pages/apartments/ApartmentData.tsx) → 误录删除                                                                                               | 按领域模型区分误录删除与退出经营，删除范围仅限指定公寓，保留人员和其他公寓 |

## 目标业务流程

图中展示用户目标和办理顺序。权限与状态转换见[领域模型](model.md)，视图组织与返回行为见[页面职责与交互设计规范](../../apps/client/DESIGN-SYSTEM.md#页面职责与交互设计规范)。

### 1. 开业、招租与入住 · S01–S06、S15–S16

```mermaid
flowchart TD
  A[新建或加入公寓] --> B[选定单栋并配置岗位]
  B --> C[建房建档或迁入旧账]
  C --> D[核对拿房合同与实际接管]
  D --> E{已接管且合同有效？}
  E -->|否| F[补办接管或续签后再检查]
  F --> D
  E -->|是| G{空置且无阻租工单？}
  G -->|否| H[查看占用或工单，等待解除]
  H --> G
  G -->|是| I{已有有效预订？}
  I -->|是| J[打开原预订]
  I -->|否| K[可直接签约或先跟进带看]
  K -->|收定留房| J
  K -->|直接签| L[核对租期与首期账款]
  J -->|转签并核对定金| L
  J -->|主动取消并退定金| G
  J -->|到期未签并留存定金| G
  L --> M[提交时复核可签条件]
  M -->|条件变化| D
  M -->|成功| N[签约占房，按起租日显示履约阶段]
  N --> O[现场交钥匙并登记入住]
  D -->|决定停止经营| P[核对整栋影响及收支，确认退出并保留旧账]
  A -->|仅误录| Q[核对公寓编号和删除范围]
  Q --> Q1[输入全名并勾选确认]
  Q1 -->|再次确认且范围未变化| Q2[清除经营数据并结束成员关系]
```

### 2. 日常经营与月末对账 · S04、S08–S11、S14

```mermaid
flowchart TD
  A[选择组合和期间] --> B[按权限查看待办]
  B --> C[租约周期费用与临时费用]
  B --> D[房间分表抄读]
  D -->|异常| E[更正或登记换表回零]
  E --> D
  D -->|确认用量| F[核对租客应收]
  C --> F
  F --> G[登记收款并核对分摊]
  G -->|不足| F
  G -->|足额或超额| H[结清，余款留预付]
  H -->|退款或误收| I[原流水详情发起退款或冲正]
  I --> F
  B --> J[维修工单完工]
  J -->|需验收或有费用| K[验收并确认费用]
  J -->|零费用免验收| L[完成工单]
  K --> L
  K -->|有费用| M[按来源核对应付]
  B --> N[按拿房合同补齐公寓总表]
  N --> N1[核对水电估算与房东账单]
  N1 -->|单独确认应付| M
  M --> O[付款，超付则追回]
  G --> P[按发生月核对收支流水]
  I --> P
  O --> P
  P --> R[月报分看现金、押金、毛利与空置]
  F -->|账期应收| R
  M -->|账期应付| R
```

### 3. 租约变动与交房 · S06–S07、S12–S13

```mermaid
flowchart TD
  A[租约详情查看合同、履约、计划] --> B{办理意图}
  B -->|续租或更正| C[核对条款和影响，提交并留版本]
  C --> A
  B -->|预约退换房| D[登记日期，换房另选目标房]
  D -->|取消计划，保留原占用| A
  D -->|到日办理| E[复核有效计划及房间条件]
  B -->|直接办理| E
  E -->|冲突| A
  E -->|通过| F[核对终表、钥匙、定损和押金]
  F --> G[处理原待收，试算净额]
  G -->|未解决欠款或重算变化| F
  G -->|确认| H[正数实收，负数实退，零额无现金]
  H --> I{交房类型}
  I -->|退房| J[结算与释放占用一起办结]
  I -->|换房| K[原约结算、新约签订与占用切换一起办结]
  J --> L[查看只读办理记录]
  K --> L
  L --> A
  J -->|符合撤回条件| M[从详情作废结算并恢复占用]
  M --> A
```
