# UI 重构迭代三：详情页统一「页头身份区 + Tabs」模板

## 完成内容

按 `docs/03-UI设计/ui-design-scheme.html` §6.3 详情页模板，将 4 个详情页 + 组织设置页统一为新设计规范，业务逻辑（mutation / 弹窗 / 表单 / 流程）100% 保留。

### 新增公共组件
- **DetailHeader**（`apps/web/src/components/DetailHeader.tsx`）：详情页页头身份区 —— 返回按钮 + 渐变首字块 + 标题 + 状态标签 + 等宽副标题（关键编号/起止日期/金额）+ 右侧操作区（1 个主操作 + 1 个危险操作）。已加入 barrel 导出。
- CSS 补充 `.ux-detail-head` / `.ux-detail-avatar`（44px 渐变首字块，indigo #6366f1→#c7d2fe）。

### 页面改造
| 页面 | 改造要点 |
|---|---|
| **LeaseDetailPage** | Card title/extra → DetailHeader（首字块=租客姓氏；标题「租客 · 房号」；副标题=起止日期·账期·租金；操作区=激活/变更/续租/退租/押金清算/收款）。新增「概览」Tab 收纳原 Descriptions；附加费/押金/账单 Tab 保留；enumTag→EnumStatusTag、Tag→StatusTag |
| **MasterLeaseDetailPage** | 原「信息卡 + 内容卡」两张 Card 合并为 DetailHeader + PageCard(Tabs)，新增「概览」Tab（16 项 Descriptions 全保留）；押金/总表抄表/应付记录 Tab 不变；enumTag→EnumStatusTag；返回改 onBack |
| **ApartmentDetailPage** | Card → DetailHeader（副标题=地址·楼层·房间/空置数摘要）；新增「概览」Tab；房间/表计 Tab 保留；enumTag→EnumStatusTag；加 404 空态 |
| **CheckoutDetailPage** | 重写：手写头部 → DetailHeader（tags=提前退租/租客退租|房东退房/验收单状态）；「作废重算」按钮从 ④ 卡片头部上移至页头操作区（符合「1 危险 + 1 主操作」规范）；四步向导 ux-steps 保留；4 张步骤卡片手写 ux-card → PageCard；ux-tag span → StatusTag；enumTag → EnumStatusTag |
| **OrganizationPage** | Card → PageHeader + PageCard(Tabs)；移除 `void enumTag;` hack 及无用 import |

### 验证
- `tsc --noEmit` ✅ / `eslint --fix` ✅ / `vite build` ✅（chunk 体积警告为既有问题）
- 残留检查：pages 目录已无 `enumTag` / 详情页无 antd `Card`（仅 LoginPage 合理保留）

## 备注
- 详情页「概览」Tab 均使用 antd `Descriptions` 3 列（响应式 xs/sm/md），符合设计规范 §6.3。
- CheckoutDetailPage 保持四步向导的流程化布局（验收单是流程页，不适合拆 Tabs），仅统一页头与卡片容器。
