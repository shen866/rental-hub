# 定向回归记录

以下六批为 `deab77d9` 及当时工作区的历史记录，保留当时的用例范围与结果。当前候选版需独立取证。

## 第一批定向验证

在本地隔离 PostgreSQL 和 Chromium 上运行三个文件，共 21 条通过。删除 16 条，收款 3 条，浏览器 2 条。跳过不相关的桌面建档流程。两个审计故障场景预期返回 500，检查事务回滚和独立失败审计。正式候选版仍须重新核验。

- 资金联调使用两栋同名公寓。A 栋收款 125 元后响应丢失，按原请求号核对，数据库只有一笔。B 栋 31 笔共 2,000 元，第二页失败时隐藏合计，恢复后 32 笔共 2,125 元。再按收支、方式及月份核对。
- 删除联调验证管理员看不到租约、租客及批量删除入口，负责人取消和确认路径均有断言。其余删除入口由第三批补充。
- 复现时按[测试环境](../../development.md#测试环境)准备独立数据库、生成客户端及 Chromium，根目录依次执行下列命令。该筛选仅针对本轮三个文件。

```sh
pnpm --filter @rental-hub/client build
E2E_OPERATIONS_BROWSER=1 pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runInBand --runTestsByPath test/operations-browser.e2e-spec.ts test/operating-record-deletion.e2e-spec.ts test/client-cash.e2e-spec.ts -t '^(?!桌面建档)'
```

## 第二批定向验证

在隔离 PostgreSQL 上分次串行执行，20 条 HTTP 业务测试和 18 条集成测试通过，另有 45 条收款服务单测通过。按矩阵新增 15 条完整覆盖，换房 MOVE-03 追加重复提交断言。下列筛选合并了分次运行的用例，未选中的测试不计入通过数。

- CASH-03 在修复前强制分摊同刻写入且编号逆序，退 50 元后先收的 60 元误减至 30 元。修复后两单保留 60 和 70 元，重放不重复，再退 80 元保留 50 和 0 元。新增序列仅用于后续核销，迁移不改写旧账。历史三项分摊另测原勾选顺序。见[退款与冲正](../../domain/billing.md#退款与冲正)。
- D2 以合同和固定凭证独立列出预期，少收、全收、次月退押按同一账本推进。起租月水电以两笔独立费用凭证入账，实际抄表出账另由 MTR 验证。少收时净流入 1600 元，补齐后 2000 元，毛利均为 500 元。次月退押 300 元后押金余额 1200 元。另以月界前后两笔收款核对发生月和未收余额。仍需财务人员独立复核并签署。
- 首次迁移回归发现旧测试将挂牌户型列为废弃字段。按现行挂牌迁移修正为核对户型、朝向的类型、长度及可空性后复跑通过。

```sh
pnpm --filter @rental-hub/api exec jest --runInBand --runTestsByPath src/modules/bills/services/payments.service.spec.ts
pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runInBand --runTestsByPath test/payment-refund.integration-spec.ts test/cash-consistency.integration-spec.ts test/migrations.integration-spec.ts
pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runInBand --runTestsByPath test/lease-changes.e2e-spec.ts test/lease-charges.e2e-spec.ts test/merged-checkout.e2e-spec.ts test/master-lease-lifecycle.e2e-spec.ts test/independent-books.e2e-spec.ts test/room-deposit.e2e-spec.ts test/receivable-policy.e2e-spec.ts -t '待入住可编辑|换房预留排除|分表换表及回零|原欠费和尾期|退房同时核对|总表估算与应付|D2 独立对账|上海月界|批量抄表缺值|指定先收|押金 1500|到期后可录入新合同|两张账单按选中顺序|混合收款及次月原款退款|历史收款同刻'
```

## 第三批定向验证

覆盖剩余 15 条 P0 的主要风险，其中 13 条从部分转为完整。IMP-04 还需授权的旧版脱敏备份与独立清单，OPS-05 还需按 D5 定时写入、加密备份和恢复实测。PILOT-01 由试点人员独立验收。执行记录模板保持待测。

- 预订并发核对房态及失败方残留，0 元和 300 元预订分别核对签约余额。退出前同栋同时有在租、到期占用和已退房合同，退出后逐笔核对押金、预付、欠款和历史。续签另核总表接续、原实付、免租后首期 1000 元及第二期 1150 元。
- 真实 Chromium 联调覆盖受限岗位的公寓管理和经营删除入口、主动退出、浏览器后退与刷新。组合 AB 及查看 C 后的读权、余额和导出在 HTTP 层核验。
- 季度基线验证逐日调度。年度在同一隔离库以固定日期和交易安排推进 2099 年 1 月至 2100 年 1 月。三栋 5、85、10 间，初始分别在租 3、76、1 间，5 名员工。每月按关键日期运行出账服务，按房间批量抄表，月末核对房间与租约对应、押金期初及变动、欠款、预付、实收付原单和经营毛利。跨年重新导出全部 36 份月报并核对期初。月报未收余额随补缴更新，历史现金按原发生月保留。
- 全年应收 958603 元，按 80 间每月 1000 元，扣两个月空置，加半年调租 600 元及换表复核 3 元。押金抵租 100 元，经营实收 958503 元。拿房 35 个付租月每月 1500 元，加维修 80 元，应付和实付均为 52580 元，毛利 906023 元。
- Docker 使用临时项目和合成交易。迁入前后逐表比较源库摘要，两次转换均核对凭证标识及 203.46 元应付。两次本地构建验证了写入、失败自动回退、手动回退、再写和切回。备份截点保留前三笔编号付款，第四笔列为增量，刷新后四笔齐全。按模拟故障时刻到最后确认交易及恢复读写核账完成时刻计，本次 RPO 3 秒，RTO 22 秒。第三批当时未安装 age，加密分支由第四批验证。同工作区两次构建无法验证真实新旧版本的兼容性，正式演练应传入上个发布版本目录。

按[测试环境](../../development.md#测试环境)准备隔离库、生成客户端和浏览器。以下为分次执行的用例合并筛选。容器命令仅用于独立演练项目。

```sh
pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runInBand --runTestsByPath test/room-rental-maintenance.e2e-spec.ts test/client-prototype.e2e-spec.ts test/master-lease-lifecycle.e2e-spec.ts test/client-month.e2e-spec.ts test/auth.e2e-spec.ts test/operating-record-deletion.e2e-spec.ts test/apartment-removal.e2e-spec.ts -t '统一房态中签约|预订定金 .*元锁房|维修 80 元|整栋退出释放|预订要求完整|挂牌资料、跨寓|同一空房仅|待生效免租及递增|到期后可录入新合同|组合 AB 仅|密码错误返回 401|无清理权限或跨栋操作|误录删除只清理'
pnpm --filter @rental-hub/client build
E2E_OPERATIONS_BROWSER=1 pnpm --filter @rental-hub/api exec jest --config ./test/jest-postgres.cjs --runInBand --runTestsByPath test/operations-browser.e2e-spec.ts -t '误录删除：权限'
pnpm test:quarter
pnpm test:year
node --test scripts/ci-scope.test.mjs
bash scripts/test-apartment-restore.sh
bash scripts/test-deployment.sh
```

## 第四批定向验证

本轮按主要断言统计，自动化齐备与实际运行达标分开。P0 的 IMP-04 仍需脱敏历史库及独立清单，PILOT-01 需试点签认。正式验收须重新收集同一候选提交的证据。

- PostgreSQL 和 HTTP 定向回归覆盖两份合同同量异价、混合建房拒绝、并发带看、房东联系方式、起租前后交接、停用服务、零费验收、改期重约、缺失房态和分摊、模型超时、费用目录、事件重放与脱敏。普通退房按现行规则先取消再改期，交钥匙只能在起租后办理。
- Chromium 联调从房源和租约两条路径分别完成结算，核对后退刷新、押金、结算和收付款。工作台跨组合核对当日到期，收清后返回待收归零。另验房东入口、同名租客、剪贴板、慢请求锁定、丢响应和失败恢复。导入取消时浏览器暂停，由父进程检查待处理批次及零房东合同，再继续原迁入用例。浏览器断言通过，但快速切换详情时服务端曾记录租约详情请求 QueryRunnerAlreadyReleasedError，后续复测见第五批。
- 小规模 100 间房，18 个查询各 20 次，最高 P95 为 88.9 ms，SQL 次数均达标。D5 混合短测运行 120 秒，四个窗口共 400 次，查询 280、付款 80、报表 40，综合 P95 为 582 ms。失败和超时均为零，80 笔应付、付款与独立请求号相符，低谷无排队或积压。未跨日，未跑中大规模基准或正式 72 小时长稳。
- **第四批发现的性能阻断项**　12 名员工、500 间房、三年数据的轮换负载连续两次出现 10 秒请求超时，已保留硬阈值并补充失败轮次及接口诊断。连接池耗尽和释放的独立用例通过。第三次单独复现为第 0 轮预热 ledger/overview 超时 10003 ms，当时共 3 连接、0 排队，服务端记录 QueryRunnerAlreadyReleasedError。当时未进入稳态，后续复测见第五批。
- 严格 Docker 演练使用同工作区构建、合成数据和临时 age 1.4.0，错钥和截断均失败并清理。备份恢复后按截点比对 101 行摘要，前三笔付款完整，第四笔列为增量，刷新副本后四笔齐全。模拟故障 02:23:51 UTC，读写与核账完成 02:24:14 UTC，RPO 300 秒、RTO 23 秒。仅是本机演练，未接触生产数据、真实定时器、异地副本和生产密钥。
- CI 核对脚本 5 项测试通过，未读取远端 CI 实际运行结果。复现参数及前置条件见[开发指南](../../development.md#测试环境)。以下命令串行执行，保留失败项，不能以混合短测替代轮换负载。

```sh
RENTAL_SCALE=small pnpm test:scale
RENTAL_LOAD_SECONDS=35 pnpm test:load
RENTAL_MIX_SECONDS=120 pnpm test:mixed
pnpm test:recovery
node --test scripts/ci-scope.test.mjs
```

## 第五批性能与停机回归

性能数据与连接释放验证见[性能与停机回归记录](performance.md)。

## 第六批长稳和验收

[长稳记录](soak.md)列出本机长稳、跨日对账、回归证据及当时尚缺的条件。IMP-01 补齐手机错行修正及取消后的查库断言。

## 用户故事关联的复验脚本

以下保留原页面评审列出的验证入口，未登记候选版本的执行结果。

| 故事     | 已覆盖的行为                                                                                                             | 定向验证                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| S06、S12 | 履约状态与预约并列，预约可取消，结算返回时保留输入                                                                       | [双端联调](../../../apps/client/test/operations-live.mjs)                 |
| S11      | 总表双表计量、回零权限、续签接续及更正后保留付款                                                                         | [合同生命周期](../../../apps/api/test/master-lease-lifecycle.e2e-spec.ts) |
| S14      | 20,001 笔同月收款的末页、跨月退款归属和组合筛选                                                                          | [流水分页](../../../apps/api/test/payment-refund.integration-spec.ts)     |
| S15      | [退出经营](../../../apps/client/src/pages/master-leases/ApartmentExit.tsx)在应收变化时拒绝旧预览，保留原账并防止重复结算 | [退出与账务](../../../apps/api/test/lease-charges.e2e-spec.ts)            |
| S16      | 仅在随机隔离测试库验证同名公寓隔离、权限、确认、事务回滚、会话撤销和人员保留                                             | [误录清理](../../../apps/api/test/apartment-removal.e2e-spec.ts)          |
