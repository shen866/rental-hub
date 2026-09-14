import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { Payment } from '../bills/entities/payment.entity';
import type { ImportHandover } from '../leases/entities/import-handover';
import { Lease } from '../leases/entities/lease.entity';
import type { DataSource, EntityManager } from 'typeorm';
import { ImportBulkResult } from './entities/import-bulk-result.entity';
import { ImportHandoverService } from './import-handover.service';

const leaseId = '4c1a4d4e-0000-4000-8000-000000000001';
const batchId = '4c1a4d4e-0000-4000-8000-000000000002';

const handover = (): ImportHandover => ({
  sourceName: '台账A',
  leaseRef: 'L001',
  batchId,
  cutoffDate: '2026-09-01',
  termType: '固定期限',
  occupancy: '在住',
  rentKnown: true,
  cycleKnown: true,
  waterPriceKnown: true,
  powerPriceKnown: true,
  depositKnown: true,
  keyDepositKnown: true,
  rentFrom: null,
  waterReadingId: null,
  powerReadingId: null,
  waterBillingMode: null,
  powerBillingMode: null,
  managementStatus: 'STAGED',
  managedAt: null,
});

/** 列表读取用的账单形态：租赁关系与明细一并返回，日期为数据库回读的日历日字符串。 */
const listedBill = (overrides: Partial<Bill> = {}) =>
  ({
    id: 'bill-1',
    leaseId,
    source: BillSource.HISTORY,
    status: BillStatus.UNVERIFIED,
    historicalRef: 'B001',
    dueDate: '2026-08-05',
    totalAmount: 1800,
    openingReductionAmount: 50,
    openingPaidAmount: 0,
    items: [
      { periodStart: '2026-08-01', periodEnd: '2026-08-31' },
      { periodStart: '2026-07-01', periodEnd: '2026-07-31' },
    ],
    lease: {
      id: leaseId,
      importHandover: handover(),
      room: { roomNo: '101', apartment: { name: 'A 公寓' } },
      tenant: { name: '张三' },
    },
    ...overrides,
  }) as unknown as Bill;

const queryBuilder = () => {
  const builder = {
    where: jest.fn(),
    andWhere: jest.fn(),
    innerJoin: jest.fn(),
    innerJoinAndSelect: jest.fn(),
    leftJoin: jest.fn(),
    leftJoinAndSelect: jest.fn(),
    select: jest.fn(),
    addSelect: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    skip: jest.fn(),
    take: jest.fn(),
    getManyAndCount: jest.fn(),
    getRawOne: jest.fn(),
  };
  for (const method of [
    'where',
    'andWhere',
    'innerJoin',
    'innerJoinAndSelect',
    'leftJoin',
    'leftJoinAndSelect',
    'select',
    'addSelect',
    'orderBy',
    'addOrderBy',
    'skip',
    'take',
  ] as const)
    builder[method].mockReturnValue(builder);
  return builder;
};

/** 列表与汇总各建一个 QueryBuilder，按创建顺序返回以便分别断言。 */
const listSetup = (rows: Bill[] = []) => {
  const page = queryBuilder();
  page.getManyAndCount.mockResolvedValue([rows, rows.length]);
  const summary = queryBuilder();
  const builders = [page, summary];
  const dataSource = {
    getRepository: jest.fn(() => ({
      createQueryBuilder: jest.fn(() => builders.shift()),
    })),
  } as unknown as DataSource;
  return { service: new ImportHandoverService(dataSource), page, summary };
};

const verifiedBill = (id: string, totalAmount: number) =>
  ({
    id,
    leaseId,
    source: BillSource.HISTORY,
    status: BillStatus.UNVERIFIED,
    totalAmount,
    openingPaidAmount: 0,
    paidAmount: 0,
    dueDate: null,
  }) as unknown as Bill;

/** 逐条核实用例的状态化替身：账单状态保存在内存里，便于断言未提交项没被改动。 */
const verifySetup = (bills: Bill[]) => {
  const state = new Map(bills.map((bill) => [bill.id, { ...bill }]));
  let sequence = 0;
  const bulkRepo = {
    save: jest.fn((value: object) =>
      Promise.resolve({ id: `result-${++sequence}`, ...value }),
    ),
    update: jest.fn(() => Promise.resolve()),
  };
  const billRepo = {
    findOne: jest.fn((options: { where: { id: string } }) =>
      Promise.resolve(state.get(options.where.id) ?? null),
    ),
    save: jest.fn((bill: Bill) => {
      state.set(bill.id, bill);
      return Promise.resolve(bill);
    }),
  };
  const leaseRepo = {
    findOne: jest.fn(() =>
      Promise.resolve({ id: leaseId, importHandover: handover() }),
    ),
    save: jest.fn((lease: Lease) => Promise.resolve(lease)),
  };
  const paymentRepo = { existsBy: jest.fn(() => Promise.resolve(false)) };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Bill
        ? billRepo
        : entity === Lease
          ? leaseRepo
          : entity === Payment
            ? paymentRepo
            : entity === ImportBulkResult
              ? bulkRepo
              : (() => {
                  throw new Error('unexpected repository');
                })(),
  } as unknown as EntityManager;
  const dataSource = {
    getRepository: (entity: unknown) =>
      entity === Bill
        ? {
            findOneBy: jest.fn((where: { id: string }) =>
              Promise.resolve(state.get(where.id) ?? null),
            ),
          }
        : bulkRepo,
    transaction: jest.fn((run: (manager: EntityManager) => unknown) =>
      run(manager),
    ),
  } as unknown as DataSource;
  return {
    service: new ImportHandoverService(dataSource),
    state,
    bulkRepo,
    billRepo,
  };
};

describe('跨租约待核实账单列表', () => {
  it('只取 HISTORY 未核实账单，并叠加来源台账、任务、租约与关键词筛选', async () => {
    const { service, page, summary } = listSetup();
    await service.openingBills({
      page: 2,
      pageSize: 10,
      sourceName: '台账A',
      leaseId,
      batchId,
      keyword: '101',
    });
    expect(page.where).toHaveBeenCalledWith('bill.source = :source', {
      source: BillSource.HISTORY,
    });
    expect(page.andWhere).toHaveBeenCalledWith('bill.status = :status', {
      status: BillStatus.UNVERIFIED,
    });
    expect(page.andWhere).toHaveBeenCalledWith(
      'bill."importBatchId" = :batchId',
      { batchId },
    );
    expect(page.andWhere).toHaveBeenCalledWith('bill."leaseId" = :leaseId', {
      leaseId,
    });
    expect(page.andWhere).toHaveBeenCalledWith(
      `lease."importHandover" ->> 'sourceName' = :sourceName`,
      { sourceName: '台账A' },
    );
    expect(page.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('ILIKE'),
      {
        keyword: '%101%',
      },
    );
    expect(page.skip).toHaveBeenCalledWith(10);
    expect(page.take).toHaveBeenCalledWith(10);
    // 汇总复用同一筛选条件，口径与列表一致
    expect(summary.where).toHaveBeenCalledWith('bill.source = :source', {
      source: BillSource.HISTORY,
    });
    expect(summary.andWhere).toHaveBeenCalledWith(
      `lease."importHandover" ->> 'sourceName' = :sourceName`,
      { sourceName: '台账A' },
    );
  });

  it('汇总按筛选后的全量统计，不受当前页条数影响', async () => {
    const { service, page, summary } = listSetup([listedBill()]);
    summary.getRawOne.mockResolvedValue({
      billCount: '12',
      amountTotal: '3600.567',
      leaseCount: '3',
    });
    const result = await service.openingBills({});
    expect(page.getManyAndCount).toHaveBeenCalled();
    expect(summary.select).toHaveBeenCalledWith('COUNT(bill.id)', 'billCount');
    expect(summary.addSelect).toHaveBeenCalledWith(
      'COALESCE(SUM(bill.totalAmount), 0)',
      'amountTotal',
    );
    expect(summary.addSelect).toHaveBeenCalledWith(
      'COUNT(DISTINCT bill.leaseId)',
      'leaseCount',
    );
    expect(result).toMatchObject({
      total: 1,
      summary: { billCount: 12, amountTotal: 3600.57, leaseCount: 3 },
    });
  });

  it('列表项返回房间、来源编号、费用期间与金额口径', async () => {
    const { service } = listSetup([listedBill()]);
    const result = await service.openingBills({});
    expect(result.items).toEqual([
      {
        billId: 'bill-1',
        billRef: 'B001',
        leaseId,
        leaseRef: 'L001',
        apartmentName: 'A 公寓',
        roomNo: '101',
        tenantName: '张三',
        managementStatus: 'STAGED',
        periodStart: '2026-07-01',
        periodEnd: '2026-08-31',
        dueDate: '2026-08-05',
        totalAmount: 1800,
        reductionAmount: 50,
        openingPaidAmount: 0,
      },
    ]);
  });

  it('没有待核实账单时汇总为零而不是空值', async () => {
    const { service } = listSetup();
    const result = await service.openingBills({});
    expect(result).toMatchObject({
      items: [],
      total: 0,
      summary: { billCount: 0, amountTotal: 0, leaseCount: 0 },
    });
  });
});

describe('批量核实期初已收', () => {
  it('单条失败不影响其它条，未提交的账单保持待核实', async () => {
    const { service, state, bulkRepo, billRepo } = verifySetup([
      verifiedBill('a', 1800),
      verifiedBill('b', 1000),
      verifiedBill('c', 500),
    ]);
    const results = await service.verifyOpeningBills(
      {
        items: [
          { billId: 'a', paidAmount: 1500 },
          { billId: 'b', paidAmount: 2000 },
        ],
      },
      'op-1',
    );
    expect(results).toEqual([
      { billId: 'a', success: true, runId: results[0].runId },
      {
        billId: 'b',
        success: false,
        error: '期初已收不能超过减免后应收',
        runId: results[0].runId,
      },
    ]);
    expect(state.get('a')).toMatchObject({
      openingPaidAmount: 1500,
      paidAmount: 1500,
      status: BillStatus.UNPAID,
    });
    expect(state.get('b')).toMatchObject({
      openingPaidAmount: 0,
      paidAmount: 0,
      status: BillStatus.UNVERIFIED,
    });
    // 未提交的账单不补零
    expect(state.get('c')).toMatchObject({
      openingPaidAmount: 0,
      paidAmount: 0,
      status: BillStatus.UNVERIFIED,
    });
    expect(billRepo.save).toHaveBeenCalledTimes(1);
    expect(bulkRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'VERIFY_OPENING',
        billId: 'a',
        leaseId,
        operatorId: 'op-1',
        status: 'PENDING',
      }),
    );
    expect(bulkRepo.update).toHaveBeenCalledWith('result-1', {
      status: 'SUCCESS',
    });
    expect(bulkRepo.update).toHaveBeenCalledWith('result-2', {
      status: 'FAILED',
      error: '期初已收不能超过减免后应收',
    });
  });

  it('重复提交同一账单该条幂等失败并给出既有原因', async () => {
    const { service } = verifySetup([verifiedBill('a', 1800)]);
    const results = await service.verifyOpeningBills(
      {
        items: [
          { billId: 'a', paidAmount: 1800 },
          { billId: 'a', paidAmount: 1800 },
        ],
      },
      'op-1',
    );
    expect(results[0]).toMatchObject({ success: true });
    expect(results[1]).toMatchObject({
      success: false,
      error: '仅尚未核实且无后续收款的历史账单可核实期初已收',
    });
  });

  it('已全额收款核实后账单转为已结清', async () => {
    const { service, state } = verifySetup([verifiedBill('a', 1800)]);
    const results = await service.verifyOpeningBills(
      { items: [{ billId: 'a', paidAmount: 1800 }] },
      'op-1',
    );
    expect(results[0]).toMatchObject({ success: true });
    expect(state.get('a')).toMatchObject({
      openingPaidAmount: 1800,
      paidAmount: 1800,
      status: BillStatus.PAID,
    });
  });

  it('未知异常按系统错误提示，不泄漏内部信息', async () => {
    const { service, bulkRepo, billRepo } = verifySetup([
      verifiedBill('a', 1800),
    ]);
    billRepo.findOne.mockImplementation(() => {
      throw new Error('connection terminated unexpectedly');
    });
    const results = await service.verifyOpeningBills(
      { items: [{ billId: 'a', paidAmount: 100 }] },
      'op-1',
    );
    expect(results[0]).toMatchObject({
      success: false,
      error: '系统错误，请重试该账单',
    });
    expect(bulkRepo.update).toHaveBeenCalledWith('result-1', {
      status: 'FAILED',
      error: '系统错误，请重试该账单',
    });
  });

  it('账单不存在时不写入批量结果', async () => {
    const { service, bulkRepo } = verifySetup([]);
    const results = await service.verifyOpeningBills(
      { items: [{ billId: 'missing', paidAmount: 100 }] },
      'op-1',
    );
    expect(results[0]).toMatchObject({
      success: false,
      error: '历史账单不存在',
    });
    expect(bulkRepo.save).not.toHaveBeenCalled();
  });
});
