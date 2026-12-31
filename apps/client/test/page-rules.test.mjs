import { unbilledCharge } from '../src/pages/leases/recurringRules.ts';
import { assistantGuide } from '../src/pages/dashboard/assistantGuide.ts';
import { businessTime } from '../src/lib/today.ts';
import { permissionGroups } from '../src/pages/team/permissions.ts';
import {
  actionLabel,
  quotaLabel,
  auditSummary,
} from '../src/pages/access/platformLabels.ts';
import { apartmentNames } from '../src/auth/apartmentNames.ts';
import {
  compareRooms,
  roomColumns,
} from '../src/components/business/Matrix/placement.ts';
import {
  compareFloors,
  roomCaption,
} from '../src/components/business/Picker/roomSelection.ts';
import { orderPriority } from '../src/pages/work-orders/orderSummary.ts';
import {
  initial,
  matchesViewing,
  matchesIntent,
} from '../src/pages/leases/viewing.ts';
import { quickAccess } from '../src/pages/dashboard/quickAccess.ts';
import { contractExpiry } from '../src/pages/master-leases/contractExpiry.ts';
import { statementSummary } from '../src/pages/bills/statementSummary.ts';
import {
  expenseAmount,
  expenseDeadline,
} from '../src/pages/expenses/expenseSummary.ts';
import { businessDay, monthLabel } from '../src/lib/today.ts';
import { nextLeaseTrail } from '../src/pages/leases/leaseTrail.ts';
import {
  canStartCheckout,
  bookingSubject,
} from '../src/pages/leases/directoryRules.ts';
import { read } from '../src/lib/read.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { preview, blank } from '../src/pages/checkouts/finalReadings.ts';
import {
  draft,
  dial,
  estimateDials,
} from '../src/pages/expenses/utilityReadings.ts';
import {
  agrees,
  matches,
  sum,
  reconciled,
} from '../src/pages/ledger/journalMetrics.ts';
import { usage } from '../src/pages/meter-readings/meterUsage.ts';
import { monthlyRents, roomSpec } from '../src/pages/rooms/roomFacts.ts';

test('办理时间按上海零点换日，跨年和带偏移量的同一时刻归入同一天', () => {
  assert.equal(businessDay('2026-12-31T15:59:59.999Z'), '2026-12-31');
  assert.equal(businessDay('2026-12-31T16:00:00Z'), '2027-01-01');
  assert.equal(businessDay('2027-01-01T00:00:00+08:00'), '2027-01-01');
});

test('房间摘要优先使用挂牌户型，兼容历史分项数据', () => {
  assert.equal(
    roomSpec({ layout: '开间', bedroomCount: 2, area: 30 }),
    '开间 · 30㎡',
  );
  assert.equal(
    roomSpec({ bedroomCount: 2, livingRoomCount: 1, direction: '南' }),
    '2室1厅 · 朝南',
  );
  assert.equal(
    monthlyRents([{ id: 'A', rentCycle: 'QUARTERLY', rentAmount: 6000 }]).get(
      'A',
    ),
    2000,
  );
});
test('抄表保留上下期约束和换表前后两段用量', () => {
  assert.equal(usage(10, '12', 11), null);
  assert.equal(usage(10, '9', null), null);
  assert.equal(usage(10, '5', null, { old: '12', initial: '1' }), 6);
  assert.equal(usage(null, '5', null), null);
});
test('退房终表缺少读数时不给出试算，正常按分计价', () => {
  const meter = { billingStartValue: 10, unitPrice: 2.5 };
  assert.equal(preview(meter, blank), undefined);
  assert.deepEqual(preview(meter, { ...blank, value: '13.5' }), {
    usage: 3.5,
    cents: 875,
  });
});
test('总表起始数不携带单价，水电两项合计按各自用量计算', () => {
  const water = { ...draft(), value: '12', price: '3' };
  const power = { ...draft(), value: '24', price: '0.5' };
  assert.equal(dial(water, '', true).price, undefined);
  const result = estimateDials(
    { water, power },
    { water: 10, power: 20 },
    undefined,
    false,
    '',
  );
  assert.equal(result.ready, true);
  assert.equal(result.estimate, 8);
});
test('经营月报对账拒绝未知分类和金额不一致', () => {
  const totals = {
    billProgress: { receivable: 0, payable: 0 },
    received: 0.3,
    paid: 0,
    tenantDepositNet: 0,
    landlordDepositNet: 0,
  };
  const entries = [0.1, 0.2].map((amount) => ({
    category: '经营实收',
    amount,
  }));
  assert.equal(agrees({ totals, entries }), true);
  assert.equal(agrees({ totals, entries: entries.slice(1) }), false);
  assert.equal(
    agrees({ totals, entries: [...entries, { category: '未知', amount: 0 }] }),
    false,
  );
  assert.equal(
    sum(entries, (r) => r.amount),
    0.3,
  );
  assert.equal(matches('现金流水', '租客押金'), false);
});

test('办理后返回详情或记录时移除已提交的任务，保留上层入口', () => {
  assert.deepEqual(nextLeaseTrail(['moveIn'], 'history'), ['history']);
  for (const task of ['renew', 'amend']) {
    assert.deepEqual(nextLeaseTrail(['contract', task], 'contract'), [
      'contract',
    ]);
  }
  assert.deepEqual(nextLeaseTrail(['deposit', 'CHARGE'], 'deposit'), [
    'deposit',
  ]);
  assert.deepEqual(nextLeaseTrail(['transfer'], 'handover'), ['handover']);
  assert.deepEqual(nextLeaseTrail(['handover'], 'home'), []);
  assert.deepEqual(nextLeaseTrail(['checkout'], 'home'), []);
  assert.deepEqual(nextLeaseTrail(['contract'], 'tenant'), [
    'contract',
    'tenant',
  ]);
});

test('文本字段保留零，去掉首尾空白，文件不会被当作文本', () => {
  const form = new FormData();
  form.set('value', ' 0 ');
  form.set('file', new Blob(['data']));
  assert.equal(read(form, 'value'), '0');
  assert.equal(read(form, 'missing'), '');
  assert.equal(read(form, 'file'), '');
});

test('应付列表区分未付、非现金抵扣、超付追回、实付和作废原额', () => {
  const bill = {
    totalAmount: 199.5,
    paidAmount: 50,
    settlementOffsetAmount: 0,
    status: 'UNPAID',
  };
  assert.deepEqual(expenseAmount(bill), { label: '剩余应付', amount: 149.5 });
  assert.deepEqual(expenseAmount({ ...bill, settlementOffsetAmount: 49.51 }), {
    label: '剩余应付',
    amount: 99.99,
  });
  assert.deepEqual(
    expenseAmount({ ...bill, paidAmount: 200, status: 'REFUND_PENDING' }),
    { label: '待追回', amount: 0.5 },
  );
  assert.deepEqual(
    expenseAmount({ ...bill, settlementOffsetAmount: 149.5, status: 'PAID' }),
    { label: '实付金额', amount: 50 },
  );
  assert.deepEqual(expenseAmount({ ...bill, status: 'VOID' }), {
    label: '原应付',
    amount: 199.5,
  });
});

test('经营月报分别核对账期毛利和到期明细，拒绝跨栋、跨月或缺数快照', () => {
  const totals = {
    apartmentId: 'a',
    period: '2026-12',
    receivable: 0.3,
    expectedReceivable: 0.2,
    payable: 0.5,
    expectedPayable: 0.5,
    writeOffLoss: 0.01,
    grossProfit: -0.21,
    utilityDiff: 0,
    vacancyCost: null,
    billProgress: { receivable: 0.1, payable: 0 },
    received: 0,
    paid: 0,
    tenantDepositNet: 0,
    landlordDepositNet: 0,
  };
  const entries = [{ category: '到期应收', amount: 0.1 }];
  const valid = (changes) =>
    reconciled({ totals: { ...totals, ...changes }, entries }, 'a', '2026-12');
  assert.equal(valid({}), true);
  for (const change of [
    { apartmentId: 'b' },
    { period: '2026-11' },
    { grossProfit: -0.2 },
    { payable: null },
    { utilityDiff: NaN },
    { received: 0.1 },
  ])
    assert.equal(valid(change), false);
  assert.equal(
    sum([totals], (r) => r.vacancyCost),
    null,
  );
});

test('拿房合同按业务日区分过期、当天和未来 30 天，远期与无期限不提醒', () => {
  const day = '2028-02-01';
  assert.equal(contractExpiry('2028-01-31', day), '已过期');
  assert.equal(contractExpiry(day, day), '今天到期');
  assert.equal(contractExpiry('2028-03-02', day), '30 天后到期');
  assert.equal(contractExpiry('2028-03-03', day), undefined);
  assert.equal(contractExpiry(undefined, day), undefined);
});

test('退房列表与租约详情使用同一办理条件', () => {
  const today = '2026-12-27';
  const lease = {
    canSettle: true,
    startDate: today,
    plannedTransferDate: null,
    plannedTransferRoomId: null,
  };
  assert.equal(canStartCheckout(lease, today, true), true);
  assert.equal(canStartCheckout(lease, today, false), false);
  for (const change of [
    { canSettle: false },
    { startDate: '2026-12-28' },
    { plannedTransferDate: '2026-12-29' },
    { plannedTransferRoomId: '201' },
  ]) {
    assert.equal(canStartCheckout({ ...lease, ...change }, today, true), false);
  }
});

test('办理记录只去除预订房号中完整重复的公寓名前缀', () => {
  assert.equal(
    bookingSubject('青松 · 北区', '青松', '青松 · 101', '张三'),
    '青松 · 北区 · 101 · 张三',
  );
  assert.equal(
    bookingSubject('青松', '青松', '青松阁 · 101', null),
    '青松 · 青松阁 · 101',
  );
});

test('工作台仅累加可登记公寓的待收笔数，缺失数据不补零', () => {
  const cards = [
    { apartmentId: 'a', collectibleCount: 2 },
    { apartmentId: 'b', collectibleCount: 5 },
  ];
  const can = (id, key) =>
    key === 'bill:view' || (id === 'a' && key === 'payment:collect');
  const access = quickAccess(cards, can);
  assert.equal(access.collect, true);
  assert.equal(access.count, 2);
  assert.equal(quickAccess([{ apartmentId: 'a' }], can).count, undefined);
  const view = quickAccess(
    cards,
    (_, key) => key === 'bill:view' || key === 'lease:view',
  );
  assert.equal(view.bills, true);
  assert.equal(view.leases, true);
  assert.equal(view.collect, false);
  assert.equal(view.count, undefined);
  assert.equal(view.sign, false);
});
test('工作台不跨公寓合并查看与办理权限', () => {
  const access = quickAccess(
    [{ apartmentId: 'a' }, { apartmentId: 'b' }],
    (id, p) => (id === 'a' ? p.endsWith(':view') : !p.endsWith(':view')),
  );
  for (const key of ['collect', 'meter', 'expenses', 'sign'])
    assert.equal(access[key], false);
});

test('选房按数值倒序排楼层，未分层始终在末尾，同房号回显所属公寓', () => {
  assert.deepEqual(['未分层', '2', '-1', '10', '0'].sort(compareFloors), [
    '10',
    '2',
    '0',
    '-1',
    '未分层',
  ]);
  assert.equal(
    roomCaption('青松', { floor: null, roomNo: '102' }),
    '青松 · 未分层 · 102',
  );
  assert.equal(
    roomCaption('云杉', { floor: 1, roomNo: '102' }),
    '云杉 · 1 层 · 102',
  );
});
test('预约意向按区域、房型与月租同时匹配，未填不限', () => {
  const room = { apartment: '青松', layout: '2室1厅', rent: 1950 };
  const intent = {
    region: '滨江',
    layout: '2室',
    minRent: 1800,
    maxRent: 1950,
  };
  assert(matchesIntent(room, '滨江路', intent));
  assert(matchesIntent(room, '', { region: '青松' }));
  assert(matchesIntent({ apartment: '青松' }, '', {}));
  assert(!matchesIntent(room, '西湖路', intent));
  assert(!matchesIntent({ ...room, layout: '1室' }, '滨江路', intent));
  assert(!matchesIntent({ ...room, rent: undefined }, '滨江路', intent));
  assert(!matchesIntent({ ...room, rent: 1951 }, '滨江路', intent));
});

test('预订房只在全部和已预订条件下出现', () => {
  const room = { reserved: true, planned: true };
  for (const status of ['全部', '已预订', '可出租', '即将退租'])
    assert.equal(
      matchesViewing(room, { ...initial, status }),
      ['全部', '已预订'].includes(status),
    );
  assert(!matchesViewing({ planned: false }, { ...initial, status: '已预订' }));
});

test('带看状态与房源一致，租金范围包含边界并排除缺少报价的房间', () => {
  const filter = { ...initial, status: '即将退租', rent: ['1500', '2000'] };
  assert.equal(matchesViewing({ planned: true, rent: 1500 }, filter), true);
  assert.equal(matchesViewing({ planned: true, rent: 2000 }, filter), true);
  assert.equal(matchesViewing({ planned: true, rent: 2100 }, filter), false);
  assert.equal(matchesViewing({ planned: false, rent: 1800 }, filter), false);
  assert.equal(matchesViewing({ planned: true }, filter), false);
});

test('待处理工单跨栋按预计完工时间排序，同一时间按 ID 稳定排序，历史仍按创建时间倒序', () => {
  const rows = [
    {
      id: 'c',
      apartmentId: '甲',
      createdAt: '2026-12-03',
      expectedCompletionAt: '2026-12-12',
    },
    {
      id: 'b',
      apartmentId: '乙',
      createdAt: '2026-12-01',
      expectedCompletionAt: '2026-12-11',
    },
    {
      id: 'a',
      apartmentId: '甲',
      createdAt: '2026-12-02',
      expectedCompletionAt: '2026-12-11',
    },
  ];
  const ids = (scope) =>
    rows.toSorted(orderPriority(scope)).map((row) => row.id);
  assert.deepEqual(ids('OPEN'), ['a', 'b', 'c']);
  for (const scope of ['LOG', 'CLOSED'])
    assert.deepEqual(ids(scope), ['c', 'a', 'b']);
});

test('账单分列实收和应退，抵扣结清不把原额当作现金', () => {
  const bill = {
    status: 'UNPAID',
    totalAmount: 2600,
    collectibleAmount: 2600,
    paidAmount: 0,
    refundAmount: 0,
  };
  assert.equal(statementSummary(bill).status, '未收');
  assert.deepEqual(
    statementSummary({
      ...bill,
      status: 'PARTIAL',
      paidAmount: 400,
      collectibleAmount: 2200,
      refundAmount: 20,
    }),
    { status: '部分收款', label: '待收', amount: 2200 },
  );
  const closed = { ...bill, status: 'PAID', collectibleAmount: 0 };
  assert.equal(statementSummary(closed).amount, 0);
  assert.equal(statementSummary({ ...closed, status: 'VOID' }).amount, 2600);
  assert.equal(
    statementSummary({ ...closed, status: 'REFUND', refundAmount: 80 }).amount,
    80,
  );
});
test('应付逾期按日历日计算，跨闰日，结清、作废和待追回不催付', () => {
  const row = { dueDate: '2024-02-28', status: 'UNPAID' };
  assert.equal(expenseDeadline(row, '2024-02-28'), '2024-02-28 · 今日到期');
  assert.equal(expenseDeadline(row, '2024-03-01'), '2024-02-28 · 已逾期 2 天');
  for (const status of ['VOID', 'PAID', 'REFUND_PENDING'])
    assert.equal(
      expenseDeadline({ ...row, status }, '2024-03-01'),
      '2024-02-28 到期',
    );
  assert.equal(monthLabel('2025-01'), '2025年1月');
  assert.equal(monthLabel('2025-13'), '选择月份');
});

test('房态矩阵按楼层降序、房号自然顺序，未分层同尾号不重叠', () => {
  const rooms = [
    { floor: null, no: '201' },
    { floor: 1, no: '10' },
    { floor: 2, no: '202' },
    { floor: null, no: '101' },
    { floor: 1, no: '2' },
  ].sort(compareRooms);
  assert.deepEqual(
    rooms.map((r) => r.no),
    ['202', '2', '10', '101', '201'],
  );
  const columns = roomColumns(rooms);
  assert.notEqual(columns.get(rooms[3]), columns.get(rooms[4]));
});

test('同名公寓补充各自地址，唯一名称或缺少地址时不追加编号', () => {
  const a = { apartmentId: 'id-123456', name: '青松' };
  const b = { apartmentId: 'id-654321', name: '青松' };
  const c = { apartmentId: 'id-789012', name: '云杉' };
  const show = apartmentNames([
    { ...a, address: '市区甲路', addressDetail: '甲路' },
    { ...b, addressDetail: '乙路' },
    { ...c, addressDetail: '丙路' },
  ]);
  assert.equal(show(a), '青松 · 甲路');
  assert.equal(show(b), '青松 · 乙路');
  assert.equal(show(c), '云杉');
  assert.equal(apartmentNames([a, b])(a), '青松');
});

test('岗位权限按业务分组，兼任去重且未收录权限不丢失', () => {
  const grouped = permissionGroups([
    'bill:view',
    'room:view',
    'bill:view',
    'payment:collect',
    'new:view',
  ]);
  assert.deepEqual(
    grouped.map((g) => g.items),
    [['room:view'], ['bill:view', 'payment:collect'], ['new:view']],
  );
});
test('平台配额区分继承、不限和零，单栋审计不显示占位建寓数', () => {
  assert.deepEqual([-2, -1, 0, 1].map(quotaLabel), [
    '继承默认',
    '不限',
    '0',
    '1',
  ]);
  assert.equal(actionLabel('system.initialize'), '初始化系统');
  assert.equal(auditSummary('quota.apartment', '成员 -1'), '成员 不限');
  assert.equal(auditSummary('quota.apartment', '成员 3'), '成员 3');
  assert.equal(
    auditSummary('quota.apartment', '失败 · 成员 -1'),
    '失败 · 成员 不限',
  );
  assert.equal(auditSummary('other', '成员 -1'), '成员 -1');
  assert.equal(
    auditSummary('quota.user', '公寓 -2 成员 -1 房间 0'),
    '公寓 继承默认 · 成员 不限 · 房间 0',
  );
  assert.equal(
    auditSummary('quota.apartment', '公寓 0 成员 3 房间 -1'),
    '成员 3 · 房间 不限',
  );
  assert.match(businessTime('2026-01-31T16:30:01Z'), /2026.02.01 00:30:01/);
});

test('助手只推荐可查看的页面，未授权或未知问题回到全部功能', () => {
  assert.equal(
    assistantGuide('本月收支情况', (p) => p === 'bill:view').path,
    '/bills?view=flows',
  );
  assert.equal(
    assistantGuide('维修进度', (p) => p === 'work_order:view').path,
    '/orders',
  );
  assert.equal(assistantGuide('本月收支情况', () => false).path, '/all');
  assert.equal(assistantGuide('天气', () => true).path, '/all');
});

test('未出账费用删除按起租日定位，短月不漂移，拒绝已出账和预付覆盖', () => {
  const eligible = (startDate, nextMonth, prepaidThrough = null) =>
    unbilledCharge('2026-01-31', { startDate, nextMonth, prepaidThrough });
  assert.equal(eligible('2026-02-27', 0), true);
  assert.equal(eligible('2026-02-28', 1), true);
  assert.equal(eligible('2026-03-30', 1), true);
  assert.equal(eligible('2026-03-31', 3), false);
  assert.equal(eligible('2026-03-31', 2, '2026-04-30'), false);
});
