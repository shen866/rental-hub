# 后端架构

[系统架构](overview.md) · [后端开发说明](../../apps/api/README.md) · [后端工程规范](../../apps/api/AGENTS.md)

## 应用与模块

[main.ts](../../apps/api/src/main.ts) 创建 NestJS 应用，应用[全局 HTTP 配置](../../apps/api/src/app.setup.ts)并注册关闭钩子。[AppModule](../../apps/api/src/app.module.ts) 组合配置、数据库、调度、鉴权、审计和业务模块。

[业务模块](../../apps/api/src/modules/)按用例提供查询和写入能力。同一领域可包含多个模块。定位跨域操作时，先从[领域分层](../domain/model.md#领域分层)确定协调方，再沿模块公开服务查到各自的写入点。

## 一次请求如何执行

1. **验证身份**　初始化和限流守卫检查服务状态与请求频率。[鉴权模块](../../apps/api/src/modules/auth/auth.module.ts)注册身份、会话范围和权限守卫。受保护的请求需要明确的会话范围与访问策略，具体职责见[从路由到响应](../../apps/api/README.md#从路由到响应)。
2. **建立上下文**　[会话范围守卫](../../apps/api/src/common/guards/session-scope.guard.ts)区分账号和公寓凭据。请求携带公寓上下文时，[业务拦截器](../../apps/api/src/common/interceptors/business.interceptor.ts)将它绑定到当前异步调用链。数据库访问时再按事务复核授权，见[公寓隔离](database.md#公寓隔离)。
3. **执行业务**　控制器接收校验后的参数并调用服务。需要原子提交的跨模块写入共享事务中的 `EntityManager`。请求上下文可以覆盖多次数据库操作，事务边界由用例决定。
4. **记录与返回**　[操作审计](../../apps/api/src/modules/audit/operation-audit.interceptor.ts)记录写请求的操作者、目标和结果。结束当前会话的操作在业务事务中记录成功审计。普通成功响应由全局拦截器包装，异常由[过滤器](../../apps/api/src/common/filters/http-exception.filter.ts)映射为 HTTP 错误。

## 后台执行与失败恢复

[每日出账任务](../../apps/api/src/daily-billing/daily-billing.job.ts)从调度器进入，按公寓组织工作。后台任务通过[系统上下文](../../apps/api/src/shared/database/business-context.ts)绑定目标公寓和版本，不依赖浏览器会话。

需要延后处理的事件由[发布器](../../apps/api/src/modules/events/outbox-publisher.service.ts)写入 Outbox。调用方传入业务事务的管理器时，事件与业务数据一起提交。[派发器](../../apps/api/src/modules/events/outbox-dispatcher.service.ts)在启动时及后续轮询中领取事件，交给进程内总线。投递失败会累计尝试次数，达到上限后等待人工补投。排查时分别核对原业务提交、事件状态和消费者结果。

应用关闭时，业务拦截器停止接收新任务，并等待已进入处理链的控制器和同步审计结束。浏览器断开连接不能作为写入失败的依据。
