# 公寓经营用户故事

依据[领域模型](model.md)、[路由](../../apps/client/src/App.tsx)和当前实现推导经营端故事。角色代表工作职责，同一人可以兼任，实际权限逐栋判断。范围从账号已登录开始，覆盖五个首页及相关经营任务。平台运维、账号安全和助手对话不在本次范围内。

按故事编号查阅[业务流程图](../business/flows.md)和[验收矩阵](../acceptance/cases.md)。测试依据见[覆盖分析](../acceptance/coverage.md)。预约带看入口的启用条件见[客户端配置](../../apps/client/README.md#启动与配置)。

## 用户故事

**S01 · 分配岗位与汇总多栋账务**　作为负责人，我要在[公寓管理](../../apps/client/src/pages/apartments/ApartmentDetail.tsx)中为成员分配岗位，再按[公寓组合](../../apps/client/src/pages/groups/GroupsPage.tsx)汇总账务，避免混账。查看单栋档案时，当前组合保持不变。两栋中只有一栋有账单查看权限时，只统计这一栋。选择空组合时，结果为空。

**S02 · 接管公寓与建房**　作为店长，我要在筹备期通过[房间管理](../../apps/client/src/pages/rooms/ManageRooms.tsx)建立房间档案，并在[拿房合同](../../apps/client/src/pages/master-leases/ContractDetail.tsx)中确认整栋接管，以便判断何时可以签约。尚未接管、合同已过期或房间有阻止出租的工单时，都不能新签租约。

**S03 · 迁入旧台账**　作为接手旧账的店长，我要在[数据迁移](../../apps/client/src/pages/imports/Migration.tsx)中选定公寓、上传台账并核对字段匹配结果。确认迁入前，我能定位并修正出错的行。迁入后，我能核对导入结果和首个接续账期。

**S04 · 处理今日待办**　作为管家，我要从[工作台](../../apps/client/src/pages/dashboard/DashboardPage.tsx)的今日待办进入对应的[房源](../../apps/client/src/pages/rooms/RoomDetails.tsx)或租约，找到需要处理的房间。同一公寓组合下，待办数量与目标列表一致。办完后刷新，已完成的事项从待办中移除。

**S05 · 从招租意向到签约**　作为招租员，我要在[招租](../../apps/client/src/pages/leases/RecruitView.tsx)中登记意向并匹配房间，按客户意愿收取定金留房或直接签约。预订仍有效时，只能从原单的[预订详情](../../apps/client/src/pages/leases/prospect/BookingDetails.tsx)进入[签约核对](../../apps/client/src/pages/leases/SignLease.tsx)，定金只抵扣一次。主动取消后的退款和预订到期后的定金留存都能分别追溯。

**S06 · 核实占用与办理入住**　作为管家，我要结合[房态](../../apps/client/src/pages/rooms/status.ts)和[租约详情](../../apps/client/src/pages/leases/LeaseHome.tsx)确认房间由谁占用、合同是否到期，以及下一步是否需要[办理入住](../../apps/client/src/pages/leases/detail/MoveIn.tsx)。签约即占房，履约阶段取决于起租日，钥匙交接另行记录。我能同时看到预约和履约状态。

**S07 · 续租与更正条款**　作为管家，我要办理[续租](../../apps/client/src/pages/leases/Renewal.tsx)或通过合同[变更](../../apps/client/src/pages/leases/Amendment.tsx)更正条款，核对后变更生效。我能在[办理记录](../../apps/client/src/pages/leases/detail/LeaseHistory.tsx)中查到旧版本和变更依据，查看后返回原租约。

**S08 · 录入读数与处理异常**　作为抄表员，我要逐房录入或使用[批量抄表](../../apps/client/src/pages/meter-readings/Batch.tsx)，并从[读数详情](../../apps/client/src/pages/meter-readings/ReadingSummary.tsx)核对结果。换表时，我能用旧表终值和新表起值衔接用量。明确失败的项目可以单独重试，结果未知时先查记录。

**S09 · 收租与纠正误收**　作为财务，我要从[账单](../../apps/client/src/pages/bills/BillsPage.tsx)登记[收款](../../apps/client/src/pages/bills/Collection.tsx)，并通过[押金台账](../../apps/client/src/pages/leases/DepositLedger.tsx)核对押金。部分收款后仍能看到待收余额，超收部分转为预付款。从[原交易](../../apps/client/src/pages/bills/PaymentActions.tsx)办理退款或误收冲正后，余额与押金流水应当一致。

**S10 · 维修验收与付款**　作为维修负责人，我要通过[维修工单](../../apps/client/src/pages/work-orders/Orders.tsx)限制受影响房间的出租，验收后将费用交给财务在[应付与支出](../../apps/client/src/pages/expenses/ExpenseDetail.tsx)中处理。工单完成后解除该工单造成的出租限制。有费用的工单验收后只生成一张对应的应付单，超付款项可以追回。

**S11 · 核对房东水电应付**　作为财务，我要从公寓档案、拿房合同或应付计划进入[公寓总表](../../apps/client/src/pages/expenses/UtilityMeter.tsx)，选定公寓、合同和期间，核对起止读数、用量及房东水电应付的来源。发现缺少读数时，我可以补录。

**S12 · 退房与释放房间**　作为管家，我要从[租约详情](../../apps/client/src/pages/leases/LeaseDetails.tsx)预约退房或当场办理[退房结算](../../apps/client/src/pages/checkouts/Checkout.tsx)，结清后释放房间。预约和取消预约都不释放房间。核对净额后，同一笔结算只办结一次，符合条件时才可作废并恢复占用。

**S13 · 同栋换房与交接**　作为管家，我要为租客安排同栋[换房](../../apps/client/src/pages/leases/Transfer.tsx)，完成[交接](../../apps/client/src/pages/leases/TransferHandover.tsx)和结算核对后再释放原房。取消预约时保留原房占用。办结后，原租约和新租约可互相查阅，房租押金结转，钥匙押金单独结算。

**S14 · 核对月度经营结果**　作为经营者，我要通过[经营月报](../../apps/client/src/pages/ledger/Ledger.tsx)和[收支流水](../../apps/client/src/pages/bills/Receipts.tsx)核对毛利、现金和空置情况，并追溯数据来源。毛利按账期核算，现金按实际发生月统计，押金单列。缺失数据不能显示为零，即使历史记录跨越多年，也能查到指定月份。

**S15 · 续签拿房合同与退出经营**　作为负责人，我要从[拿房合同详情](../../apps/client/src/pages/master-leases/ContractDetail.tsx)办理续签或整栋退出经营，并保留旧账。退出前，我能核对影响范围。退出后，所有仍在履约的房间占用都已释放，历史欠款、押金和预付款仍然保留。

**S16 · 清理误录公寓**　作为有管理权限的经办人，我要从[公寓管理](../../apps/client/src/pages/apartments/ApartmentsPage.tsx)进入[公寓数据管理](../../apps/client/src/pages/apartments/ApartmentData.tsx)，确认目标公寓属于误录后再删除。我能区分误录删除与正常退出经营的影响，删除范围仅限指定公寓，人员资料和其他公寓的数据均保留。
