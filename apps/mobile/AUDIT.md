# 移动端全量实现审查报告

- 审查日期：2026-11-08
- 审查基线：`DESIGN.md`、`AGENTS.md`、当前移动端源码、已生成的 API 类型及相关后端状态约束。
- 审查方式：只读静态审查 + 接口契约交叉核对 + 静态检查与生产构建。**未执行会改变业务数据的收退款、签约、退租等运行时操作。**

## 1. 范围与分级

覆盖：

- 49 个 TypeScript / TSX 源文件、全局样式、路由与认证边界。
- 工作台与三类待办、公寓与房间、账单与收退款、抄表、合同与退租换房、团队与系统设置、登录。
- 全部 14 个 `Popup`、共享组件、React Query 查询与 mutation、响应式、安全区、键盘和读屏语义。

按共同根因合并后：

- **P0：0 项**。
- **P1：14 类**：业务闭环阻断、财务信息错误、数据隔离或大范围功能不可用。
- **P2：21 类**：明确的规范偏离、边界场景错误或可访问性问题。
- **P3：8 类**：工程质量、一致性与性能改进。

> P1/P2 的数量是“问题类别”，不是受影响的页面数量。分页、Picker、弹层关闭等问题会同时影响多个页面。

## 2. P1：优先修复

### P1-1 退出或切换账号没有清理 React Query 缓存

**证据**

- `src/auth/AuthContext.tsx:31-50` 只清理 localStorage 和认证 state。
- `src/App.tsx:18-29` 的 QueryClient 跨登录状态常驻。
- `src/pages/settings/SettingsPage.tsx:13-17` 和 `ChangePasswordPage.tsx:24-28` 均在同一 SPA 会话中退出并回登录页。

**影响**

A 账号退出后改登 B 账号，旧查询仍保留。新页面发起请求前可能先渲染 A 的账单、合同、成员等缓存，形成同设备跨账号数据暴露窗口。

**建议**

在认证边界取消并清除受保护查询；退出必清，不同 userId 登录也应清理。增加“A 登录 → 退出 → B 登录”的缓存隔离测试。DESIGN 的“后台刷新保留旧内容”不能跨身份套用。

### P1-2 退租可以发起，但移动端没有验收结算闭环

**证据**

- `src/pages/leases/LeaseTerminatePopup.tsx:29-40` 能发起退租并提示继续验收结算。
- `src/pages/leases/LeaseDetailPage.tsx:117-122` 对 `TERMINATING` 只显示静态说明。
- `src/pages/CheckoutTodoList.tsx:59-66` 也只返回合同详情。
- `src/App.tsx:32-54` 没有 checkout / settlement 路由；移动端没有调用已生成的 `checkoutsControllerSettle`。

**影响**

合同进入退租中后，用户无法在移动端完成定损、终表、租金结算、押金收退及最终结算，待办无法消除。

**建议**

提供独立结算页面或完整弹层，并在退租中合同和退房待办放置真实主入口。未实现前不应只留下无法收尾的办理路径。对应 DESIGN §4.8。

### P1-3 换房表单缺少现场结算必需数据

**证据**

`src/pages/leases/LeaseTransferPopup.tsx:51-65` 只提交目标房、日期、原因、租金、终表读数和说明，没有：

- `rentSettlementMode / dailyRent / dailyRentStartDate`
- `damageDeduction`
- `paymentAmount / paymentMethod`
- `refundMethod`

后端 `apps/api/src/modules/checkouts/services/lease-checkout.service.ts:401-448` 要求周期账单先结清；净补收必须提交相等金额与收款方式，净退付必须提交退付方式。

**影响**

产生尾期租金、水电、定损或其他净补退时，换房请求会失败。当前“确认换房”也没有充分表达“现场结清并换房”的后果。

**建议**

补齐结算字段、净额确认和条件校验，按钮改为“现场结清并换房”，明确押金内部结转及新租约为待首款。

### P1-4 签约、变更和换房没有按公寓定价模式组织字段

**证据**

- `src/pages/rooms/LeaseCreatePopup.tsx:82-84,104-110,170-181` 永远同时提交管理费与默认 `4 / 1` 的水电单价。
- `src/pages/leases/LeaseEditPopup.tsx:30-38,91-105` 永远允许编辑这三类字段。
- `src/pages/leases/LeaseTransferPopup.tsx:51-65` 又不提交目标房所需的水电单价、管理费及其他新租约条款。
- 后端 `apps/api/src/modules/leases/services/leases.service.ts:176-213` 要求：
  - 管理费模式不得自行配置水电加价，水电价须省略或与上游一致。
  - 水电差价模式管理费必须为 0，且必须填写水电单价。
- `apps/api/src/modules/leases/services/renew-lease.service.ts:82-100` 表明换到差价模式房间时必须提供目标租约水电单价。

**影响**

管理费模式签约可能因默认水电价与上游不一致而失败；差价模式允许填写必然被拒绝的管理费；换到差价模式房间会因缺少水电价而失败。

**建议**

以目标房间的 `pricingMode` 驱动字段显示、默认值和 payload；管理费模式只收管理费，差价模式只收水电单价。换房还需补齐付款周期、付款日、押金等目标租约条款。

### P1-5 抄表待办与录入流程不是系统真实的抄表任务闭环

**证据**

- `src/pages/BusinessTodos.tsx:25,34,38-48` 用 `PENDING` 账单代替抄表任务，按房间去重，并用账单 `dueDate` 判断逾期。
- 系统已有 `useMeterReadingsControllerListTasks`，任务 DTO 包含缺初始读数、应抄月份、`billingDate` 和任务逾期状态；桌面端也使用该接口。
- `src/pages/bills/MeterReadingPopup.tsx:54-71,115-120` 在上期读数为 null 时仍允许提交；后端 `billing-engine.service.ts:1065-1100` 会拒绝缺失的上期读数。
- `src/pages/rooms/LeaseCreatePopup.tsx:69-88` 未提供 API 已支持的初始水、电读数字段。

**影响**

缺初始读数、尚未形成 `PENDING` 账单等任务不会出现在工作台；已进入的首次或历史不完整抄表又可能必然失败。

**建议**

以真实任务接口建立移动抄表列表和录入流程，保留账单详情的补录入口作为补充；缺上期读数时提供补录路径并禁止无效提交。不要按账单房间集合推断完整任务量。

### P1-6 普通超收退款与负额结算退付混用接口，且负额卡片方向错误

**证据**

- `src/pages/bills/BillActions.tsx:77-80` 只在 `REFUND_PENDING` 显示退款。
- `src/pages/bills/PaymentActionPopup.tsx:39-45` 一律调用 `billsControllerRecordRefund`。
- 后端 `payments.service.ts:784-853` 明确该接口只处理 `source=SETTLEMENT && totalAmount<0` 的净退付单。
- 普通超收形成的 `REFUND_PENDING` 应关联原收款调用 `paymentsControllerRefund`。
- 负额结算单未退完时可为 `UNPAID`，但 `src/pages/bills/BillsPage.tsx:83-87,106-112` 会显示“待收款 / 待收 ¥0.00”。
- `src/pages/BusinessTodos.tsx:23-24,49-57` 还会把这类负额单计入“账单收款”数量并把金额钳为 0，形成无真实可执行动作的假待办。

**影响**

真正可退付的负额结算单没有入口；普通超收展示了必然失败的入口；列表还把退付方向展示成应收方向。

**建议**

按账单来源、金额方向和退款状态分流接口；普通超收选择可冲正的原收款。卡片显示“待退付 / 可退金额”，操作统一为“登记退付”，说明不会自动发起转账。

### P1-7 后端允许的 `PENDING` 收款与 `WRITTEN_OFF` 追缴没有可用入口

**证据**

- `src/pages/bills/BillActions.tsx:51-53` 排除了 `PENDING`。
- 虽包含 `WRITTEN_OFF`，但 `collectibleAmount` 对该状态固定为 0，动作不会出现。
- `src/pages/bills/PaymentActionPopup.tsx:70` 也使用同一个 0 作为金额上限。
- 后端 `payments.service.spec.ts:64-67` 明确允许 `PENDING` 先收已确认金额；`109-119` 明确允许核销账单追缴。

**建议**

将有余额的 `PENDING` 纳入收款；为 `WRITTEN_OFF` 单独计算可追缴金额，并同步修正按钮门槛、卡片金额与弹层校验。

### P1-8 核销记录把真实核销额显示成 `¥0.00`

**证据**

- `src/pages/bills/BillDetailPopup.tsx:147-152` 对 `payment.allocations?.reduce(...)` 求和。
- 后端 `bills.service.ts:534-553` 没有加载嵌套的 `payment.allocations`，且已把当前记录的 `payment.amount` 设置为本单 allocation 金额。
- `src/lib/format.ts:3-4` 又把 undefined 格式化为 0。

**影响**

存在真实核销时也显示“核销 ¥0.00”，属于确定的财务信息误报。

**建议**

当前响应结构下直接使用 `payment.amount` 作为本单核销额。若要同时展示流水总额与本单核销额，应在 DTO 中分开返回两个字段。

### P1-9 交付逾期公寓不会出现在任何房源 Tab

**证据**

- `src/pages/apartments/ApartmentsPage.tsx:9-14,27-31` 的“筹备中”只查询 `PENDING_DELIVERY`。
- 后端按单个 status 精确过滤。
- `src/pages/apartments/ApartmentDetailPage.tsx:30-33` 却把 `DELIVERY_OVERDUE` 也视为筹备阶段。

**影响**

交付逾期公寓在经营中、筹备中、评估中、已终止四个视图中都不可见。`src/lib/labels.ts:4` 还把它显示为普通“筹备中”，弱化交付风险。

**建议**

筹备阶段查询必须同时覆盖两个状态，并保留“交付逾期”的明确中文状态。若当前单状态 API 无法表达，应扩展契约而不是在前端遗漏。

### P1-10 工作台逾期汇总与入口列表账期口径不一致

**证据**

- `src/pages/DashboardPage.tsx:64-73` 的逾期汇总不限账期，并跳转 `/bills?overdue=1`。
- `src/pages/bills/BillsPage.tsx:31,35-42` 永远默认当前月并附加 `period`。
- 后端逾期汇总也未按当前月限制，见 `bills.service.ts:564-652`。

**影响**

历史逾期计入首页笔数和金额，却在点击后的列表中消失，甚至出现“首页有逾期、列表暂无数据”。

**建议**

逾期入口使用可清除的“全部账期”模式，或让汇总与列表共享同一 period，保证同一数据口径。

### P1-11 首页结果被当作全集，列表与汇总均会静默缺数据

**证据示例**

- 账单、公寓：`pageSize:100`，见 `BillsPage.tsx:35-43`、`ApartmentsPage.tsx:27-32`。
- 合同及公寓选项：`pageSize:1000` 后在前端筛选，见 `LeasesPage.tsx:32-47`。
- 工作台待办：前 1000 条，见 `BusinessTodos.tsx:23-59`；数量使用 API `total`，金额和房间集合却只由当前 items 计算。
- 前期成本：前 100 条却标为“累计成本 / 记录数”，见 `PreparationCosts.tsx:38,53-54,88-99`。
- 房间、账单详情、成员、角色、租客、空房等也均只消费第一页。

**影响**

超过上限的记录不可达；总数与金额可能来自不同口径。即使提高 pageSize 也不能解决根本问题。

**建议**

主列表使用服务端分页或 InfiniteScroll；合同筛选尽量下沉到服务端。汇总使用专用汇总接口，若只能统计已加载数据，必须明确标注“当前已加载记录”，不得称为完整累计。

### P1-12 动作可见性没有同时遵循业务状态与 RBAC

**证据**

- `src/pages/leases/LeaseDetailPage.tsx:36,94-115` 对 ACTIVE 和 EXPIRED 使用同一 `manageable`，导致 EXPIRED 也显示“变更合同”。后端 `leases.service.ts:257-264` 只允许 ACTIVE 变更。
- `src/App.tsx:32-54` 只有 token 守卫；`SettingsPage.tsx:34-54` 永远显示团队入口。
- `StaffPanel.tsx:76-88,103-124` 与 `RolePanel.tsx:57-68,87-90` 永远显示新增、启停和编辑。
- 登录响应的 `user.role.permissions` 已包含权限，但移动端没有任何动作级权限判断。

**影响**

只读用户会看到大量必 403 的按钮；已到期合同填写变更后必失败。**后端仍会拦截，这不是越权漏洞，而是假动作与错误引导。**

**建议**

分别派生 `canEdit`、`canTransfer`、`canTerminate`，并增加共享权限判断控制路由入口和动作可见性。无权限页面给真实说明，服务端仍是最终权限边界。

### P1-13 成员停用无确认、无行级防重，并允许停用自己

**证据**

- `src/pages/settings/StaffPanel.tsx:56-71` 所有成员共用一个 update mutation。
- `StaffPanel.tsx:96-124` 的 Switch 与角色 Selector 请求中均未禁用，也没有成员级 pending。
- 停用没有说明或 Dialog；后端 `users.service.ts:130-160` 只禁止移除自己，并不禁止停用自己。

**影响**

可连续触发相互竞争的更新；误停自己会立即失去登录能力，唯一管理员可能把系统管理入口锁死。

**建议**

停用时说明“将无法登录”并确认，对自己停用增加更强保护；按 member.id 控制 pending，请求中禁用该行全部即时设置，失败后刷新并明确反馈。

### P1-14 合法小数金额与读数会被默认 `step=1` 拦截

**证据**

- `src/pages/bills/MeterReadingPopup.tsx:126-139`、`PaymentActionPopup.tsx:104-115` 的 `type=number` 均未设置 step。
- antd-mobile Input 会把 step 透传到原生 input；rc-field-form 未设置 `noValidate`，浏览器原生约束校验会先执行。
- 后端 `utility-reading.dto.ts:10-21`、`record-payment.dto.ts:28-30` 明确允许两位小数。

**影响**

输入 `12.5` 度或 `100.50` 元会产生 `stepMismatch`，原生表单校验阻止提交。面积、租金、单价、成本等其他小数字段也应一起检查，而不是只修两个弹层。

**建议**

小数输入统一设置合适的 `step`（金额和读数通常为 `0.01`），整数字段使用 `step={1}`；同时补齐 P2-5 的 Form 字段校验。

## 3. P2：规范与边界场景

### P2-1 长列表 Picker / Selector 缺少独立异步状态

- 租客：`LeaseCreatePopup.tsx:46-49,65-68,126-137`。
- 目标空房：`LeaseTransferPopup.tsx:46-49,76-81,115-127`。
- 成员角色：`StaffPanel.tsx:35-40,177-185`。
- 公寓筛选：`LeasesPage.tsx:32-33,48-65`，最多平铺 1000 个 chips。
- 权限目录：`RolePanel.tsx:28,45-49,141-150`。

加载、失败和真正为空都表现为“请选择”或空选项，没有重试。建议封装带 Skeleton / Empty / ErrorBlock / retry 的可搜索 Picker；少量选项才使用 Selector，权限按业务域分组并显示中文说明。

### P2-2 通用金额格式化把未知值转换为真实零

`src/lib/format.ts:3-4` 对 null / undefined 返回 `¥0.00`。例如接口允许 `targetRent=null`，但 `ApartmentRooms.tsx:91-94` 和 `RoomDetailPage.tsx:165` 会显示零元；`ApartmentCard.tsx:18-20,57-60` 还会把缺失目标租金按 0 参与合计，使不完整合计看起来像完整总额。应让 null / undefined 返回 `—`，只有真实数值 0 才显示 `¥0.00`；数据不完整时不得伪装完整聚合。P1-8 的核销金额还需单独修正数据取值。

### P2-3 AsyncContent 的状态矩阵仍不完整

`src/components/AsyncContent.tsx:18-53` 存在三类问题：

1. 后台刷新失败时，React Query 可保留旧 data 并设置 error，当前组件仍直接切换到错误页，未做到“旧内容 + 轻量错误反馈”。
2. 错误文案固定为“请检查网络后重试”，403、404、500 也会被误述为网络问题。
3. 工作台和经营待办把多个独立查询合并为一个 error，一个摘要失败会隐藏其他成功区域，见 `DashboardPage.tsx:51-57,78-109`、`BusinessTodos.tsx:60-87`。
4. `RoomDetailPage.tsx:58-67` 把房间与租约查询合并为最外层错误；租约失败时，已成功加载的房间基本资料也会被隐藏。

建议区分首次失败与刷新失败、保留可用旧内容，并显示真实错误原因和局部重试。

### P2-4 筛选状态、空态和 URL 没有形成一致闭环

- `AsyncContent.tsx:47-51` 永远只显示“暂无数据”；公寓、账单、合同筛选无结果时没有当前条件和清除操作。
- `BillsPage.tsx:34-47` 的 overdue 条件不可见，切 Tab 还会静默删除。
- `ApartmentsPage.tsx:20-25`、`BillsPage.tsx:27-30`、`LeasesPage.tsx:26-31` 都只在首次挂载读取 URL status，同路由参数变化后 UI 与 URL 可不一致。

建议以 searchParams 为筛选状态源，保留或明确清除其他参数；区分“无业务数据”和“筛选无结果”。

### P2-5 数字、支付方式和日期缺少完整字段级业务校验

代表位置：

- `PaymentActionPopup.tsx:104-118`：金额仅 required，支付方式无 required。
- `MeterReadingPopup.tsx:54-68,126-138`：读数倒退只 Toast，未校验 finite、非负和精度。
- `LeaseEditPopup.tsx:30-38,91-105`、`LeaseTransferPopup.tsx:51-64`：直接 `Number(...)`；空字符串可变 0，其他非法值到服务端才反馈。
- `PreparationCosts.tsx:56-61`：有效金额错误只 Toast。

应使用 Form.Item validator 校验有限数、上下限、整数 / 小数精度、日期先后和必选数组，并在对应字段附近显示错误。原生 min / max 不能替代完整业务规则。

### P2-6 登录、改密和添加成员缺少格式与密码策略校验

- `src/auth/LoginPage.tsx:51-70` 只有 required，非法手机号和短密码会消耗服务端登录尝试。
- `ChangePasswordPage.tsx:33-41,59-79` 两次密码不一致只 Toast，未展示 12–72 位且含字母数字的当前服务端策略。
- `StaffPanel.tsx:160-175` 手机号和初始密码也只有 required。

应增加手机号、密码和确认密码字段规则；请求错误仍可保留 Toast。

### P2-7 未登录回跳丢失查询参数和锚点

`src/auth/AuthContext.tsx:59-66` 只保存 `location.pathname`，`src/auth/LoginPage.tsx:12-20` 原样使用该值。未登录访问 `/leases?status=TERMINATING` 后，登录会丢失任务筛选上下文。应保存并恢复应用内的 `pathname + search + hash`。

### P2-8 提交中仍可关闭并销毁表单

各业务 Popup 的 mask / close 均未按 mutation.isPending 防护，同时又设置 `destroyOnClose`。例如：

- `PaymentActionPopup.tsx:73-80`
- `MeterReadingPopup.tsx:74-81`
- `LeaseTransferPopup.tsx:83-90`
- `RolePanel.tsx:103-109`
- `StaffPanel.tsx:130-136`

请求可能继续成功，用户却以为已取消；若随后失败，重开已丢失输入。应在 pending 时禁止关闭并明确“处理中”，或保留表单并清楚说明后台处理策略。

### P2-9 收退款 requestId 没有与操作载荷绑定

`src/pages/bills/PaymentActionPopup.tsx:36-57` 只在成功后轮换 ID。失败后用户修改金额、方式或备注仍使用旧 ID；后端会对同 ID 不同载荷返回 409。应只对同一 bill / mode / 规范化 payload 的原样重试复用 ID；载荷变化时先核实原请求是否已落账，再建立新操作意图。

### P2-10 `UNVERIFIED` 是不可达的筛选与动作死路径

- `BillsPage.tsx:17` 提供“待确认”Tab。
- `BillActions.tsx:25-33,63-70` 试图用金额调整确认。
- 后端列表始终排除 UNVERIFIED（`bills.service.ts:181-183,265-267`），详情返回 404（`544-545`），金额调整也拒绝该状态（`bill-adjustments.service.ts:40-48`）。

应移除当前死路径，接入真实的数据迁移核实流程，不用金额调整接口替代期初金额核实。

### P2-11 不定期合同在编辑与详情中均未正确处理

- `src/pages/leases/LeaseEditPopup.tsx:49-57,84-90` 对结束日期无条件 required；只想改租金也必须选择结束日，顺带把不定期合同改成固定期限。
- `src/pages/rooms/RoomDetailPage.tsx:120-122,199-202` 把 API 明确表示“不定期”的 `endDate=null` 显示为“至 —”，与真正未知值混淆。

编辑时应允许不定期合同保持空值，只有明确转为固定期限时才要求日期；详情应统一显示“不定期”，`—` 只用于真正未知或不适用。

### P2-12 多处计数和空白内容仍混淆未知与真实零

- `src/pages/TodoSummaryCard.tsx:45` 使用 `count || null`，隐藏真实 0，违反“待办为 0 仍显示真实 0”。
- `src/pages/leases/LeaseDetailPage.tsx:124-132` 和 `src/pages/rooms/RoomDetailPage.tsx:69-78` 在加载 / 失败时也显示 `bills.length` 得出的“0 期”，且不是 total。
- `src/pages/apartments/InvestmentPanel.tsx:9-20`、`ApartmentRooms.tsx:29-30,47-52` 也会在加载 / 失败时显示“0 个方案 / 0 间”。
- `src/pages/bills/BillDetailPopup.tsx:89-107` 费用项为空时只有空白，没有 Empty。

应在成功取得数据后显示服务端 total；加载 / 未知用 `—`，真实 0 明确展示，所有记录区提供空态。

### P2-13 抄表成功后工作台经营概览可能保持旧值

`src/pages/bills/MeterReadingPopup.tsx:42-48` 只失效 `/api/v1/staff/bills`。当抄表从工作台待办进入时，`DashboardPage.tsx:45` 的 ledger overview 仍挂载且不在失效范围内，应收金额可能保持旧值。应按生成 queryKey 精确失效 bills、meter tasks、ledger、rooms / leases 等待实际受影响查询。

### P2-14 签约硬编码自动续租，用户无法选择

`src/pages/rooms/LeaseCreatePopup.tsx:87` 固定 `autoRenew:true`，而 API 与桌面表单均允许配置；待首款合同又不能进入 ACTIVE 专属的变更流程。应提供默认开启但可修改的 Switch，并说明业务影响。

### P2-15 键盘与读屏语义仍有缺口

- `src/components/EntityCard.tsx:24-53` 的 `role=link` 容器可嵌套房间编辑 Button（`ApartmentRooms.tsx:109-123`），形成嵌套交互控件；评估期整卡打开编辑弹层时也未传 `opensDialog`，被错误声明为 link。应将整卡导航与编辑动作拆为同级区域，并按真实行为选择语义。
- `src/pages/settings/StaffPanel.tsx:103-111` 多个 Switch 没有包含成员姓名的可访问名称，也没有可见启停文字。
- `SettingsPage.tsx:34-54` 的可点击 List.Item 在 antd-mobile 5.43 中渲染为无 href 的 `<a>`，没有可靠键盘聚焦 / link 行为。
- `LeaseDetailPage.tsx:96-113,135-151`、`RoomDetailPage.tsx:82-99`、`BillTodoList.tsx:36-40` 等弹层触发器缺 `aria-haspopup="dialog"`。
- `TodoSummaryCard.tsx:26-57` 打开 Popup 却缺 `aria-haspopup="dialog"`，aria-label 只含“查看列表”，没有读出任务数和金额。
- `src/styles.css:91-96` 的焦点样式只覆盖 button / role；antd-mobile Input 默认移除 outline，当前没有为原生输入提供可见 `:focus-visible`。

建议使用真实 Link / Button 或补齐角色、tabIndex 与键盘行为，让可访问名称包含必要上下文，并为输入增加公开 class 下的可见焦点。

### P2-16 登录页与弹层未避让横屏左右安全区，宽屏弹层也未限宽

- `src/styles.css:824-832` 登录页只有上下 safe-area，左右固定 24px。
- `styles.css:568-591` 弹层只有顶部 / 底部处理，`.form-popup` 左右固定 16px。
- 弹层 body 没有内容最大宽度与居中约束，超过 640px 时表单可拉满整个视口。

应分别叠加 `env(safe-area-inset-left/right)`，并按 DESIGN 的 640px 内容上限处理宽屏弹层。

### P2-17 部分占位文字和房态文字对比度不足

按当前颜色实际计算：

- `--adm-color-light:#8792a3` 用于 Input 占位文字，白底对比度 **3.15:1**。
- `.mobile-search` 的 `#687587` 在 `#eef2f7` 上为 **4.17:1**。
- `.room-cell.PREPARING` 的房号继承 `#687587`，在 `#f1f2f4` 上为 **4.18:1**。

均低于普通文字 4.5:1 目标。相关位置：`styles.css:9,519-526,799-822`。正文 `--muted`、底部导航及 Hero 的已抽查组合均通过。

### P2-18 拿房合同多个真实状态被统一误标为“已终止”

`src/pages/apartments/MasterLeaseCard.tsx:16-17,25-31` 只区分 ACTIVE / DRAFT，其余全部显示“已终止”。后端实际还有 EXPIRED、RENEWED、TERMINATING、VOID，且生效状态包含 ACTIVE / EXPIRED，见 `master-lease.entity.ts:18-41`。这会把已到期、已续签、终止中和已作废都误报，并可能选错“当前合同”。应使用完整中文状态映射，并按后端生效 / 占用状态集选择当前合同。

### P2-19 公寓经营概况默认账期使用 UTC 月份

`src/pages/apartments/ApartmentDetailPage.tsx:25-27` 使用 `new Date().toISOString().slice(0,7)`。东八区每月 1 日 00:00–07:59 会得到上月账期。应复用 `src/lib/format.ts:15-17` 的 `currentMonth()`，与工作台保持同一业务账期口径。

### P2-20 清空可选数值后提示成功，但旧值实际未改变

- `src/pages/apartments/RoomEditPopup.tsx:56-63` 把空面积、楼层、目标租金转成 undefined。
- `src/pages/apartments/ApartmentEditPopup.tsx:46` 对楼层做同样处理。

部分更新会省略这些字段，但成功 Toast 仍照常出现；用户清空后重开会看到旧值。若业务允许清空，应通过 API 明确提交 null；若不允许，应在字段旁说明并禁止，不能静默忽略后宣称成功。

### P2-21 前端自行使用浏览器本地日判断逾期，与服务端业务日可能不同

`src/pages/BusinessTodos.tsx:35-37,41-48,55-58` 使用浏览器本地 `dayjs()`，服务端业务日固定为 Asia/Shanghai。非上海时区设备在午夜附近会得到不同的逾期房间和金额。应消费服务端派生的 `isOverdue` / 逾期汇总，不在客户端另算业务日；抄表任务更应使用任务自身的 `readingStatus` 和 `billingDate`。

## 4. P3：工程质量与一致性

### P3-1 八处 `void mutateAsync()` 留下未处理 Promise rejection

位置：`LeaseCreatePopup.tsx:74`、`PreparationCosts.tsx:62`、`MeterReadingPopup.tsx:68`、`PaymentActionPopup.tsx:92`、`BillActions.tsx:49`、`LeaseTransferPopup.tsx:103`、`LeaseTerminatePopup.tsx:65`、`LeaseEditPopup.tsx:72`。

即使配置 onError，mutateAsync 仍返回 rejected promise。回调式操作应使用 `mutate`，或显式 await / catch。

### P3-2 查询刷新范围有的过大、有的防重不完整

- `PaymentActionPopup.tsx:60` 和三个租约 mutation 无差别失效整个 QueryClient，会刷新无关活动查询。
- `BillActions.tsx:45-49,64-67` 在 Dialog 等待阶段没有 pending，可连击打开多个确认流程。

建议使用生成的 queryKey 精确失效，并为确认流程增加从点击开始的单一 pending。

### P3-3 验收说明仍使用单行 Input

`LeaseTerminatePopup.tsx:91-93`、`LeaseTransferPopup.tsx:165-167` 应改为 TextArea；成本与收款备注也可按预期长度统一决策。对应 DESIGN §5 的长说明控件规则。

### P3-4 账单历史仍直接展示后端英文枚举

`BillDetailPopup.tsx:119` 原样显示审计 action；`141-143` 对未映射支付方式回退英文。`labels.ts:41-47` 缺少历史存在的 `DEPOSIT_DEDUCT` 等映射。应补齐中文动作与支付方式，未知值再使用可理解的兜底。

### P3-5 搜索关键词未限制后端约定的 50 字

`BillsPage.tsx:55-60` 没有 maxLength，后端 `list-bills-query.dto.ts:32-36` 限制 50 字。超长输入会使整个列表请求变成 400，应限制长度并就近提示。

### P3-6 核销记录使用可能重复的 payment.id 作为 React key

`BillDetailPopup.tsx:136-153` 的详情数据按 allocation 展开，同一 payment 退款后可出现多条 allocation。应由 DTO 返回 allocation.id 并用作记录 key，避免 React 复用错误行。

### P3-7 首屏 bundle 偏大，且移动端没有自动化测试入口

- 所有页面在 `src/App.tsx:4-16` 同步导入，构建产物主 JS 为 **684.00 kB（gzip 212.21 kB）**，Vite 给出超过 500 kB 警告。
- `package.json` 没有移动端 test 脚本，当前关键状态机与表单缺少自动化回归保护。

建议按路由 lazy / code splitting，并优先补 P1 场景的契约和组件测试，而不是只做视觉快照。

### P3-8 少量信息层级与展示单位仍不符合手册

- `BusinessTodos.tsx:82-88` 的 Section 已是 Card，`TodoSummaryCard.tsx:40-60` 又嵌套 Card，违反“不卡片套卡片”；内层可改成语义化待办记录容器。
- `DashboardPage.tsx:37` 把低频“员工角色”系统设置放入快捷区，应保留在设置页。
- `ApartmentDetailPage.tsx:47-50,94-121` 经营中把资料入口置于经营概况前，已终止把房间置于拿房合同前，与 DESIGN §4.3 的生命周期顺序不一致。
- `DashboardPage.tsx:101-105` 出租房间只显示 `x/y`，缺少“间”单位。
- `ApartmentCard.tsx:63-66`、`ApartmentRooms.tsx:61` 未知楼层显示“— 层”，应只显示 `—`。

## 5. 已确认通过的部分

- **工程检查**：ESLint、TypeScript、Prettier、`git diff --check` 均通过；生产构建成功。移动页面与 API 代理 HTTP 200。
- **工程边界**：数据请求使用生成式 hooks / 请求函数，未发现手写业务 URL；未发现 `.adm-*` 私有选择器、`!important`、禁止缩放或全局 `overflow-x:hidden`。
- **导航与布局**：四个一级 Tab、72px 内容高度、选中胶囊、底部安全区和非 Tab 页高度处理符合当前手册；页面与 Header 有动态视口和上下安全区。
- **弹层基础**：14 个 Popup 均有关闭按钮、统一 bodyClassName、内部滚动、动态高度和底部安全区；动作弹层返回关系清晰，没有无限堆叠。
- **基础组件选择**：EntityCard、DescriptionList、StatusTag、record-list、MonthField / DateField 的主要使用场景符合手册；账单金额顺序正确，合同详情信息顺序和动作视觉层级正确。
- **异步基础**：大多数首次加载使用 `isLoading`，错误区具有真实 retry；普通 mutation 有 loading，常规 onError 不关闭、不重置输入，成功后会关闭并触发查询刷新。
- **业务状态样例**：已终止公寓不提供编辑；只有经营中公寓的空置房显示签约；ACTIVE / EXPIRED 可退租换房的状态范围与后端一致。
- **登录基础**：独立页面无底部导航，手机号 `inputMode=tel + autoComplete=username`，密码 `current-password`，登录按钮有 loading。
- **表单输入基础**：antd-mobile Input 默认 17px，不存在因小于 16px 导致 iOS 自动放大的问题；数字金额和读数大多已有 decimal 键盘。
- **窄屏规则**：320–360px 下指标、DescriptionList 和房间矩阵有对应降级；长文本容器有 min-width:0 / overflow-wrap，未通过缩小到 10px 硬塞内容。

## 6. 建议整改顺序

### 第一阶段：先消除数据隔离与假动作

1. 清理认证边界缓存。
2. 修正退款 / 退付接口分流、核销金额和负额卡片。
3. 隐藏或补齐退房结算、换房结算、EXPIRED 变更等不可完成动作。
4. 修正签约 / 换房定价模式字段和抄表任务来源。

### 第二阶段：统一数据基础设施

1. 服务端分页 / InfiniteScroll 与专用汇总口径。
2. 可搜索 AsyncPicker、权限感知动作、统一 FilterBar。
3. 扩展 AsyncContent，区分首次失败、后台刷新失败、空数据与筛选空结果。
4. 修正金额空值语义和所有计数来源。

### 第三阶段：表单、设备与工程质量

1. 字段级校验、pending 关闭策略、requestId 载荷策略。
2. 横屏安全区、对比度、键盘和读屏语义。
3. 精确 query invalidation、mutation rejection、路由拆包和自动化测试。

## 7. 修复后最小回归矩阵

- A 账号退出后登录 B 账号，任何页面都不得出现 A 的缓存。
- 只读角色、仅成员管理角色、仅角色管理角色分别检查入口和动作。
- 筹备中、交付逾期、经营中、已终止公寓均能从正确列表到达。
- 超过 100 / 1000 条时，列表可继续加载，汇总口径不混用 total 与当前页。
- 普通超收退款、负额结算退付、PENDING 已确认金额收款、WRITTEN_OFF 追缴分别验证。
- 核销记录包含同 payment 多条 allocation 时，金额与 key 均正确。
- 缺初始读数、缺上期读数、历史读数不完整、正常 PENDING 补录分别验证。
- 金额、读数、面积和单价覆盖整数及两位小数，确认不会被 stepMismatch 拦截。
- 两种定价模式分别执行签约、变更和换房；换房覆盖净补收、净退付、零净额。
- ACTIVE 与 EXPIRED、固定期限与不定期合同分别检查动作。
- 拿房合同覆盖 ACTIVE、EXPIRED、RENEWED、TERMINATING、TERMINATED、VOID 的中文状态。
- 东八区每月 1 日凌晨检查默认账期；可选数值清空后确认 UI 与服务器结果一致。
- 退租从发起到结算完成可在移动端独立闭环。
- 断网后台刷新保留旧数据；局部摘要失败不影响其他成功区域。
- 提交中点击遮罩 / 关闭、失败原样重试、修改载荷后重试均有确定行为。
- 320px、横屏刘海、Home 指示条、软键盘、键盘-only 和读屏检查。
