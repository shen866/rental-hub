# Rental Hub 文档导航

首次运行从[项目首页](../README.md)开始。环境、数据库准备和常见问题见[本地开发指南](development.md)。

## 理解业务

- **谁能做什么**　[系统功能与角色矩阵](business/function-matrix.md)区分现行岗位授权与合伙查账的目标权限。
- **用户要完成什么**　[用户故事](business/user-journeys.md)按 S01–S22 描述独立经营、合伙管理与只读查账。
- **业务如何办理**　[业务流程图](business/flows.md)按故事编号展示跨领域协作和异常分支。
- **哪些功能需要调整**　[功能调整清单](business/function-changes.md)按移除、新增、改造列出建议及实施顺序。
- **第一阶段如何改造**　[经营透明化改造方案](business/phase-one.md)说明逐栋授权、工作台和只读查账交互。
- **第五阶段**　[房源与招租合并方案](business/phase-five.md)说明房源筛选、选房办理和第五个菜单入口。
- **规则由谁维护**　[领域模型](domain/model.md)定义术语和领域边界，按[专题索引](domain/model.md#业务规则索引)查找权限、约束、状态转换和报表口径。

## 理解实现

- [系统架构](architecture/overview.md)串联运行单元、接口契约和数据流。
- [前端架构](architecture/frontend.md)说明路由、经营范围和缓存如何协作。界面规范见[设计系统](../apps/client/DESIGN-SYSTEM.md)和[页面组织与交互](../apps/client/PAGE-STRUCTURE.md)。
- [平台管理端拆分方案（六批均已在本地实施）](architecture/admin-split.md)列出迁移范围、会话策略、发布与验收批次。
- [后端架构](architecture/backend.md)说明请求如何经过守卫、业务模块、事务和审计。
- [数据库设计](architecture/database.md)说明公寓隔离、跨域引用、迁移和历史数据转换。
- [智能助手架构](architecture/assistant.md)说明模型、工具、会话与权限的边界。

## 开发、验证与发布

- 开发和评审遵循[仓库规范](../AGENTS.md)、[前端规范](../apps/client/AGENTS.md)和[后端规范](../apps/api/AGENTS.md)。
- 功能改动从[日常测试](testing/README.md)选择回归范围。准备候选版本时按[正式上线验收](acceptance/README.md)独立登记结果。
- 发布、备份、恢复和回滚见[运维手册](../deploy/README.md)。
