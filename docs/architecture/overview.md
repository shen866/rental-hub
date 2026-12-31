# 系统架构

Rental Hub 由经营端和平台管理端两个 React 应用、一个按领域划分模块的 NestJS 应用和 PostgreSQL 数据库组成。客户端和后端通过 HTTP 通信。定时任务和事件派发器在 API 进程内运行。

```mermaid
flowchart LR
    Client[经营端] --> SDK[共享 API 客户端]
    Admin[平台管理端] --> SDK
    SDK -->|HTTP| API[NestJS 请求入口]
    API --> Modules[业务模块]
    Jobs[定时任务] --> Modules
    Modules -->|TypeORM| PG[(PostgreSQL)]
    PG -->|读取待投递事件| Dispatcher[Outbox 派发器]
    Dispatcher --> Bus[进程内事件总线]
```

## 运行单元与接口契约

- [两个前端](frontend.md)独立构建，由同一 Web 镜像分别提供 `/` 和 `/admin/`。开发环境由 [Vite](../../apps/client/vite.config.ts) 代理 API 请求，部署路径和代理地址见[客户端配置](../../apps/client/README.md#启动与配置)。
- [后端](backend.md)在同一应用内组合账号、经营和平台模块。跨模块调用使用公开服务，依赖方向见[领域分层](../domain/model.md#领域分层)。
- [数据库](database.md)保存业务事实、授权关系、审计和待投递事件。应用运行连接与迁移授权连接分开管理。

接口从 NestJS 控制器和 DTO 生成 [OpenAPI 契约](../../apps/api/openapi.json)。[共享客户端](../../packages/api-client/src/index.ts)导出生成的函数、类型、Hook 和会话能力，随前端一起运行。变更步骤见[契约工作流](../../AGENTS.md#api-契约工作流重要)。

## 跟踪一次公寓操作

1. 客户端解析用户选择的公寓组合。读取或写入单栋数据时，使用目标公寓的请求上下文。
2. API 验证会话与操作权限，将授权上下文传到数据库访问层。业务模块核对对象状态并执行用例。
3. 需要一起生效的变更在同一事务内提交。允许延迟处理的下游工作可通过 Outbox 投递。
4. 客户端根据请求结果更新界面，并使受影响的查询失效。切换账号或经营范围后，旧请求结果不能覆盖新视图。

## 运行与排查

[启动脚本](../../scripts/dev.mjs)协调本地依赖、数据库准备和前后端进程。排查时先区分浏览器请求、API 就绪状态和数据库连接，再沿上述调用路径定位。生产部署、健康检查和回滚步骤见[运维手册](../../deploy/README.md)。智能助手的独立查询流程见[助手架构](assistant.md)。
