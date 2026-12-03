# 后端（apps/api）规范

NestJS 11 + TypeORM + PostgreSQL 16。修改本目录代码前必读本文档；monorepo 通用规范见根目录 `AGENTS.md`。

## 内部结构

```
apps/api/
├── src/
│   ├── modules/        # 域模块，可拆 Data（只读查询）/ 写入 / 生命周期模块
│   ├── common/         # decorators / dto / filters / guards / interceptors / utils
│   ├── config/         # app.config / database.config / env.validation（zod 校验）
│   ├── shared/         # database（TypeORM DatabaseModule、decimal transformer）、
│   │                   # 跨域共享词汇
│   ├── database/       # data-source.ts + migrations（TypeORM 迁移）
│   └── health/         # 健康检查
├── test/               # 数据库集成测试（*.integration-spec.ts）与 HTTP 测试（*.e2e-spec.ts）
├── scripts/            # docker-entrypoint.sh 等
└── openapi.json        # 由 generate:openapi 脚本导出，是前端 codegen 的输入
```

## 常规接口的统一调用结构

| 层         | 声明与执行顺序                                                                                                                                                               | 评审时能直接回答的问题                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Module     | 注册所属实体或依赖模块、controller、providers、确需公开的 exports。                                                                                                          | 哪个域拥有数据，外部从哪个入口调用？             |
| Controller | 类上标注 ApiTags 与 Controller；方法依次声明 HTTP 动词与路径、访问策略、OpenAPI 操作与响应，再绑定 Param、Query、Body 并调用 service。静态子路径放在可能匹配它的动态参数前。 | 哪条路由、谁能调用、传入什么、返回什么？         |
| DTO        | 按操作拆列表查询、创建、更新、读模型。每个外部字段同时明确类型、必填性、转换、校验和契约描述。局部更新区分省略、空值和零。                                                   | 调用者如何表达“保持原值”或“清空”？               |
| 读服务     | 规范化条件 → 构造可见范围与筛选 → 排序分页 → 批量补关联 → 纯函数映射结果。简单单条读取可直接使用 repository。                                                                | 总数与列表是否同范围？是否会逐行查库？           |
| 写服务     | 解析业务输入 → 开启或加入事务（涉及关联写入时）→ 加载并按需锁定 → 校验当前状态与重放 → 调用归属域写入口 → 返回业务结果。                                                     | 哪些写入一起成功？并发、失败、重试时会留下什么？ |

- **文件归属**：在 `src/modules/<域>/` 注册模块与控制器，简单服务就近放置，多服务域沿用 `services/`。输入和响应类型放 `dto/`，实体放 `entities/`。纯计算归所属业务，跨域依赖遵守下节的公开入口规则。
- **路由与响应**：运营端路径在控制器声明 `staff/<资源>`。UUID 路径参数使用 ParseUUIDPipe，列表参数使用查询 DTO。控制器负责 HTTP 映射，业务异常由服务抛出，成功结果交给全局拦截器包装。契约变化后运行 `pnpm codegen` 与 `pnpm codegen:check`。
- **列表查询**：各个 OR 分支均须受可见范围约束。分页按确定顺序返回，主排序值可能相同时追加唯一键。先分页取主记录，再按本页 ID 批量读取关联，映射后保持主记录顺序。复杂连接与聚合使用参数绑定；一对多连接的总数和分页按主记录计算。
- **事务写入**：外层用例持有事务，内部写入使用同一个 EntityManager 的仓储。依赖可变状态的操作在锁定后校验；并发唯一性由数据库约束或相应锁保证。有幂等键的操作在重放时核对业务参数。涉及回滚、并发与重放时用数据库集成测试验证最终状态。

服务公开入口按执行顺序组织，需要独立命名的内部步骤放在公开入口之后，声明为 private。

涉及多项关联写入时，由写服务入口开启或加入事务，内部调用依次完成锁定、校验和写入，并传递同一个 EntityManager。

## 业务实现与共享代码

- 路由绑定与 DTO 校验归 controller 和 DTO，状态判断、金额规则、业务查询条件、结果映射、事务与幂等处理归拥有该操作的域服务。多步操作在服务入口按执行顺序展开；需要命名的步骤写成同一服务的私有方法。
- 可抽到公共目录的实现限于业务无关的基础设施和工具，例如参数解析、分页、日期格式转换、数据库连接和统一响应包装。筛选条件和计算规则留在所属域内。
- 两个服务出现相似流程时，各自保留业务条件。禁止为消除表面重复建立通用 CRUD 基类、接收业务开关的查询工具或接管领域事务的通用服务。
- 同一业务事实需要多个入口使用时，由归属域公开既有操作，调用方通过下述模块边界访问。保留唯一写入口及调用方事务，禁止把同一写规则复制到多个服务。

## 架构边界（`boundaries/dependencies`，error 级）

`src/modules/*` 下的每个目录是一个域，域之间禁止直接 import 对方的内部「行为层」实现（服务 / 控制器 / DTO / 工具函数）。分层约定：

- **数据层共享**：实体属共享数据层——TypeORM 关系图是全局的，实体文件归域所有（表结构归口），跨域 import `entities/**` 合法。
- **行为层跨域**只允许经四条通道：
  1. `events` 域的领域事件（跨域写联动）；
  2. 对方的 `*.module.ts` 模块类（仅限其 exports）；
  3. 对方的 `index.ts` 门面 barrel（仅导出服务/类型/纯函数，**严禁导出模块类**，避免 ESM 循环加载）；
  4. `identity/permissions.constants.ts` 共享权限常量。
- 跨域只读查询经对方的 Data 模块，该模块只提供查询。
- 跨域写入通过归属域的公开写入模块，具体入口见[领域设计](../../docs/领域设计.md#数据归属与唯一写入口)。
- 规则已是 error 级（ESLint `boundaries/dependencies`，见根目录 `eslint.config.mjs`），新增跨域依赖必须走上述通道，CI 会直接拦截。
- 实体读取共享不等于可以跨域写入：`domain-writes/no-cross-domain-writes` 会拦截直接 Repository 写入。跨域变更必须调用数据归属域的公开服务。
- 必须在请求数据库事务内完成的跨域变更使用同步公开服务；Outbox 事件只用于允许稍后处理的审计、通知、报表等下游。异步消费者必须等待处理完成、向 dispatcher 传递异常，并保证重复投递不会重复产生业务结果。

## 运行时架构要点

- 全局前缀 `api/v1`（ADR-003）：业务端点为 `/api/v1/staff/<域>/...`（运营端 controller 自带 `staff/` 前缀）；`/api/health`、`/api/health/ready`、Swagger（`/api/api-docs`）属基础设施，不带版本号（`app.setup.ts`）。
- 成功响应由 `TransformInterceptor` 统一包装为 `{ data: ... }`；错误由 `HttpExceptionFilter` 统一为 `{ statusCode, message }`。
- 全局守卫：`SystemReadyGuard`（未初始化时拦截）、`ThrottlerGuard`（60s/120 次）；鉴权用 `JwtAuthGuard` + `PermissionsGuard`，装饰器：`@Public()`、`@Authenticated()`、`@RequirePermissions(...)`、`@RequireAny(...)`、`@CurrentUser()`。非公开路由未显式声明访问策略时默认拒绝。
- 全局 `ValidationPipe({ whitelist: true, transform: true })`；启动时用 zod 校验环境变量（`config/env.validation.ts`）。
- 安全中间件：helmet；CORS 由 `CORS_ORIGINS` 控制；密码用 bcryptjs 散列。
- 生产入口提供 `serve` 和 `migrate` 两个命令；迁移由 `deploy/deploy.sh` 以一次性 `api migrate` 容器在切换镜像前执行，失败则不切换。

## 命令

- 单测：`pnpm --filter @rental-hub/api test`（Jest，`src/**/*.spec.ts`）
- 架构规则测试：`pnpm test:architecture`（Node test，验证自定义 ESLint 边界规则）
- 集成：`pnpm test:integration`（服务事务与数据库迁移，`test/**/*.integration-spec.ts`）
- e2e：`pnpm --filter @rental-hub/api test:e2e`（Jest + supertest，**连真实 PostgreSQL**；每个文件独立临时库，最多两个 worker，超时 60s）
- 首次安装使用基线迁移 `InitialRentalSchema1795478400000`，后续变更追加迁移。
- 迁移：根目录 `pnpm db:migrate` / `db:revert` / `db:show` / `db:generate`（底层为 `src/database/data-source.ts`）；schema 变更一律走迁移文件，发布迁移只做 expand
- 导出 OpenAPI 契约：`pnpm --filter @rental-hub/api generate:openapi`（契约工作流见根目录 AGENTS.md）

## 安全注意

- 生产数据库不映射宿主机端口（helmet / 限流 / CORS 默认配置见「运行时架构要点」）。
- 涉及鉴权/权限的改动，需同步检查对应守卫与 e2e 测试。

## 环境变量（后端）

模板见根目录 `.env.example`（环境变量统一放 monorepo 根目录）：

- `API_PORT`（默认 3006）、`JWT_SECRET`（生产至少 32 字符）、`JWT_EXPIRES_IN`、`BCRYPT_SALT_ROUNDS`、`CORS_ORIGINS`、`SETUP_TOKEN`（生产必填且至少 32 字符）、`TRUST_PROXY`（0~10 的受信代理跳数，默认 0）
- `DATABASE_URL`（生产数据库密码至少 32 字符；开发指向 Docker 开发库）、`TEST_DATABASE_URL`（集成与 e2e 专用，库名用作临时库前缀，账号需有 CREATEDB 权限）、`DB_SYNCHRONIZE`（生产必须 false）
- 生产不挂载 Swagger UI/JSON；新密码统一使用 `@StrongPassword()`（8–72 位，含字母和数字）。
