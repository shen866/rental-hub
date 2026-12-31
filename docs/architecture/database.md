# 数据库设计与迁移

[系统架构](overview.md) · [后端架构](backend.md) · [数据库时间约定](../../apps/api/README.md#数据库时间)

业务对象的归属见[领域分层](../domain/model.md#领域分层)。

## 数据源与迁移

[运行时数据库模块](../../apps/api/src/shared/database/database.module.ts)通过 TypeORM 连接 PostgreSQL，自动加载模块注册的实体。[迁移数据源](../../apps/api/src/database/data-source.ts)供命令行和测试独立使用。两者从同一组[迁移文件](../../apps/api/src/database/migrations/)读取结构变化，每个迁移使用独立事务。

迁移与授权使用管理连接，常驻 API 使用受限运行角色。[运行角色准备逻辑](../../apps/api/src/database/apartment-runtime.ts)检查角色属性并配置受保护业务表的行级安全策略。连接配置和执行顺序见[本地开发指南](../development.md#新建多租户开发库)。

## 公寓隔离

1. [业务上下文](../../apps/api/src/shared/database/business-context.ts)通过 `AsyncLocalStorage` 传递当前公寓及授权校验函数。TypeORM 创建查询执行器时读取该上下文。
2. 在公寓上下文内，外层事务启动后先复核授权，再由[公寓绑定函数](../../apps/api/src/shared/database/apartment-context.ts)将 `app.apartment_id` 设置为事务局部值。授权失败会回滚事务。
3. 已有事务中的查询复用绑定。独立语句由执行器包在短事务内。提交和回滚都会清除局部设置，连接归还连接池后不会保留本次绑定。

排查范围问题时，先确认[逐栋授权](../domain/identity.md#逐栋授权)和目标公寓，再检查执行器创建时的上下文、事务绑定及运行角色。应用层权限检查与数据库行级隔离分别生效。

## 跨域引用

**目标数据库的引用方向**与领域依赖一致。物业保存公寓、房间和工单范围。租务的承包合同引用公寓，租约、占用及预订引用房间，退换房计划引用原租约，换房计划另引用目标房间。账务的结算单引用租务验收单，应付单可直接引用物业工单。当前承包关系和租约占用由租务持有。物业档案无需保存当前合同、租约或预订的反向外键，也无需触发器回写房态标签。

数据库中 `apartments` 保存物业档案。租务的 `apartment_management` 按公寓持有当前合同及上次退出合同，当前合同通过复合外键校验公寓归属。实际接管时间、退出时间、结算收入和结算支出随合同保存。公寓查询从 `apartment_overview` 读取经营状态和可出租资格。

房态汇总结果不作为物业房间表的独立写入字段。工单表只保存作业和验收事实，账务通过应付单的 `sourceWorkOrderId` 关联来源工单。

退租结算的押金应收快照保存在 `checkout_deposit_snapshots`，恢复规则见[租客交房结算](../domain/billing.md#租客交房结算)。

[取消退房预约](../domain/leasing.md#退换房计划)的记录与计划变更在同一事务内提交。

## 授权与配额

运行模式见[开发指南](../development.md)，实现见[公寓组合服务](../../apps/api/src/modules/apartment-groups/apartment-groups.service.ts)、[逐栋授权查询](../../apps/api/src/modules/operating-scope/operating-scope.service.ts)和[公寓会话服务](../../apps/api/src/modules/identity/apartment-session.service.ts)。

单间、批量、导入和恢复共用所有者锁。配额校验见[用户配额](../domain/platform.md#用户配额)。

## 服务配置

短信预设仅用于填写表单，短信统一通过公网 HTTPS 发送。模型服务测试连接使用固定文本，不写入配置，也不使用导入文件。

## 历史数据转换

以下记录既有迁移的转换口径。旧单组织数据只能在[独立恢复副本](../development.md#把现有单组织数据迁入独立库)中转换。

- **模型服务**　旧配置按原记录逐一迁移为独立服务，不按地址合并。原默认模型的开关、调用次数和超时转为导入策略。
- **短信通道**　旧版单通道配置在首次写入时转换，原有凭证和启用状态保留。
- **公寓地址**　历史地址迁移时仅拆分能唯一匹配的完整省市区或市区前缀，其余原文保留在详细地址，区划留空。
- **用户配额**　旧数据按已有各栋上限之和，加剩余可建栋数乘原每栋上限折算。无公寓且建寓额度为零的账号保留一份原房间额度。原可用总量不限时继续不限。折算与新默认值不同或原房间额度曾单独指定的账号保存个人值。
