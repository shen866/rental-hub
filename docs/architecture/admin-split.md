# 平台管理端拆分方案（六批均已在本地实施）

目标是让平台人员无需选择公寓即可管理系统，并逐步获得只读运维视图。首期交付独立的应用入口、路由、构建和测试，沿用现有 NestJS、数据库、账号体系及 Web 发布单元。六批均已在本地实施，第四、五批在隔离 Docker 环境验证，尚未发布到生产环境。当前运行方式见[前端架构](frontend.md)。

## 应用与权限边界

以 [Platform.tsx](../../apps/admin/src/access/Platform.tsx) 的入口和 [App.tsx](../../apps/client/src/App.tsx) 的兼容路径为迁移清单。新地址统一以 /admin 为前缀。首轮保留现有交互和权限粒度，先完成迁移，再单独评审页面改版。

| 现有 system 子路径 | Admin 相对路径      | 入口权限或特殊约束                        |
| ------------------ | ------------------- | ----------------------------------------- |
| 首页               | /                   | self 有平台授权，概览数据单独判断         |
| users              | /accounts/users     | accounts                                  |
| rolesAdmin         | /accounts/roles     | roles                                     |
| handover           | /accounts/handover  | admin，交接后清理会话                     |
| appeals            | /accounts/appeals   | admin，保留二次确认                       |
| platformApts       | /apartments         | access，保留单栋成员上限                  |
| quota              | /quotas             | quota、userQuota、overview 任一，分区授权 |
| sms                | /services/sms       | admin                                     |
| model              | /services/ai        | model，编辑另验 modelEdit                 |
| model-config       | /services/ai/models | model，返回 AI 功能                       |
| audit              | /audit              | audit，导出另验 exportAudit               |
| 仅管理端新增       | /ops                | admin，只读运维                           |

表中列出普通角色的入口条件及管理员专属项。沿用 admin 的现有通行规则。页面按 self 过滤菜单、直达路径和查询，写操作仍由 API 逐项校验。系统角色与公寓成员角色分开，平台公寓管理不授予进入经营账本的资格。

- **迁出**　按引用迁移 pages/access 下 Platform 系列、UserQuotas 和配额表单、平台权限与日志辅助代码，以及 pages/settings 下短信、模型和 AI 功能配置。交接与用户管理目前共用 PlatformUsers，保留两种操作语义。
- **留在 Client**　个人资料、注册、首装、用户发起申诉、建寓引导、公寓团队与角色、经营设置 Preferences、智能导入和经营审计。pages/operations/routes.ts 中的七条经营路由全部保留，包括工单、费用和月报。
- **按调用方处理**　Setup 和服务配置都使用 Submit。先核对它与 Notice、ListEmpty、OperatingAction、read、businessTime 的依赖，只共享两端确实需要的无业务依赖部分。禁止整目录移动 access、settings 或 business。

## 入口与会话

[账号规则](../domain/identity.md)限定同账号仅最后一次成功登录有效。[请求层](../../packages/api-client/src/custom-instance.ts)读取同源 localStorage 的 token，处理失效时按 BASE_URL 跳转。首期采用同源 / 和 /admin/，共享一次登录。路径分隔不提供浏览器安全隔离。若要求运维端独立信任边界，应先设计独立来源与认证交换，再开放敏感运维能力。

1. Client 在全部功能中保留有权限才显示的管理端链接，使用整页导航。Admin 直接访问时先绑定账号，再请求 account self，不挂载 ManagementShell、经营范围、助手或经营数据预取。无权限显示拒绝页及返回经营端入口，保留有效账号。
2. 未登录统一回 Client 登录。Admin 在账号绑定时登记失效回调，将当前路由映射为已登记的登录目的地。只允许回到已登记的站内路径，拒绝外部地址和循环跳转。跨应用不依赖 React Router 的 location.state，不通过 URL 传凭据。检查登录成功回跳、刷新和账号切换。
3. 两端监听凭据变化，同页退出主动处理，其他标签页同步清空查询缓存和旧账号上下文。保留助手草稿、经营选择的现有退出清理逻辑，核对在途旧请求不能覆盖新账号。权限撤销后禁止继续操作并刷新授权，区分无权与登录失效。
4. 逐项对照生成客户端的请求路径与凭据选择，尤其是 staff 下的模型配置例外。用没有公寓的平台账号验证所有管理查询和提交。发现依赖经营凭据的接口时先核定后端授权边界，禁止为绕过问题自动选中公寓。

## 实施批次

第 1 至 3 批建立共享包和管理端，第 4 批在本地与隔离环境切换入口，第 5、6 批分别完善运维和示例站。

### 1. 建立共享组件边界

- 在 packages/ui 承接两端使用的基础控件、图标、反馈、主题变量和样式入口。核对 DateField 对 client/lib/today 的依赖。配置 Tailwind 扫描共享源码，检查弹层、字体、暗色和样式加载顺序。暂缓独立 tokens 和 utils 包。
- 同步调整 Client、Guide 引用和源码展示。核对 apps/guide/src/components/sources.ts 的源码匹配、预览样式和 sample-api 替身。保留 Guide 的示例网络限制。把共享规范放在组件包，业务页面规范留在 Client。
- 完成条件为 UI 包不引用 apps，Client 和 Guide 类型检查、构建及代表性组件预览通过。将 workspace 依赖清单纳入 Docker 构建缓存层。

### 2. 建立 Admin 入口并验证一条完整路径

第二批先迁移系统审计，第三批已迁移其余系统设置。为保持旧链接可用，提前接入第 4 批中双产物构建和 Nginx 静态路由配置，尚未发布。启动与验证见 [Admin 说明](../../apps/admin/README.md)。

- 新建 apps/admin，独立 Vite base、Router basename、QueryClient、错误反馈和导航。开发环境通过同源代理访问两个应用及 API。沿用 packages/api-client 的生成 Hook。
- 先接系统审计只读列表，检验登录、权限、无公寓访问、深链刷新和错误重试。无 audit 权限时不发列表请求。核对两端同时打开、退出、换号、会话替换和 API 拒绝路径。
- 将入口映射作为兼容跳转和路由测试的统一依据。在迁移分支逐项移动实现并同步移除对应 Client 分支，旧地址随该项改为跳转。Admin 不导入 Client 源码。

### 3. 迁移其余管理功能

目前平台管理页面均由 Admin 承载。两端共用 [目的地映射](../../packages/frontend/src/adminRoutes.ts)，Client 只保留管理入口和兼容跳转。为避免重复实现，提交表单和请求反馈等依赖 API 或查询缓存的组件放入 packages/frontend。

- 先迁平台概览、公寓和配额。验证只读额度、个人额度、默认额度、单栋上限互不越权，保留筛选、详情保存和返回位置。
- 再迁系统用户、角色、手机申诉和交接。核对禁止自行提权、密码错误、交接成功后原管理员失权以及双方重新登录。
- 最后迁短信与 AI。验证凭证遮罩、预设草稿、测试通道与启用通道分离、模型只读与编辑、配置页返回。使用测试通道和隔离配置。
- 按[手工用例](../testing/manual.md)更新 PL-01 至 PL-27 及 CF、登录和申诉相关条目的入口与预期，保留编号。用真实浏览器覆盖桌面和移动端，授权变化配合相关 HTTP E2E 验证允许和拒绝路径。接口变化时执行 pnpm codegen 并核对契约差异。

### 4. 切换入口与发布

经营端「全部功能 → 系统设置」使用整页链接进入管理端。部署前按[双前端部署验证](../../deploy/README.md#双前端部署验证)检查两个应用。发布脚本只对入口执行只读冒烟检查，登录和跳转由[隔离环境浏览器用例](../../apps/admin/test/deployed.mjs)验证。

- 清理 Client 的 Platform 引用、ManagementShell 中系统标题、滚动、返回分支和 Directory 内部跳转特例。旧 /system、/system/*、/profile/system 和已有 /profile/<平台子项> 按白名单整页替换到新地址，保留个人资料路径。未知子项显示未找到。
- 修改根 Dockerfile 构建两个 dist，Admin 放在 Web 根目录的 admin/。调整 Nginx，/admin 规范化到 /admin/，管理深链回退到 /admin/index.html，缺失静态资源返回 404。保留 /api/、错误上报、/healthz 和 Client 回退。根脚本及 CI 纳入新包类型检查和构建。
- 在预发布环境核对新旧链接、静态资源、登录回跳、经营端首页和无公寓管理账号。更新开发、架构、测试、部署说明与 smoke 脚本。首期沿用[现有发布与回滚流程](../../deploy/README.md)，回滚整个兼容版本，旧版入口恢复到 /system。此阶段不承诺单端回滚。若后续要求独立发布，再拆镜像、版本记录、探活和兼容策略。

### 5. 新增只读运维页

已在本地实施。管理端通过生成客户端独立请求[存活与就绪探针](../../apps/api/src/health/health.controller.ts)，展示采集时间与最近成功时间。受保护的只读接口提供 API 版本、发布、备份和隔离恢复结果。权限边界见[平台管理](../domain/platform.md#系统运维)，采集和过期规则见[运维手册](../../deploy/README.md#只读运维)。

浏览器回归覆盖断连、数据库未就绪、缺失、过期和越权。隔离 Docker 环境验证管理端实机访问、只读挂载、发布、备份失败与成功、隔离恢复核对。生产环境尚未发布。

### 6. 按内容独立 Guide

已在本地实施。[Guide](../../apps/guide/README.md) 收录设计语言和 33 个通用组件。[Client 经营示例](../../apps/client/examples/)保留 RangeField、OperatingAction、OperationError、Notice、TaskDrawer 及写入、摘要、房态、账务四组组合。按原清单逐项验证预览、用法与源码，核对搜索、旧名称、主题和窄屏抽屉。两个站点独立构建，生产 Web 镜像只发布经营端与管理端。
