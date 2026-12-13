import { BillAudit } from '../entities/bill-audit.entity';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { DepositStatus } from '../../deposit-accounts/entities/deposit.entity';
import { DepositService } from '../../deposit-accounts';
import { LeaseBillingCursorService } from '../../leases';
import { BillsService } from './bills.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';
import { PaymentRefund } from '../entities/payment-refund.entity';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  existsBy: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  findOneBy: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
  existsBy: jest.fn().mockResolvedValue(false),
  createQueryBuilder: jest.fn(),
});

/** 链式 QueryBuilder mock：所有链式方法返回自身，终态方法可单独 stub */
const createQbMock = () => {
  const qb: Record<string, jest.Mock> = {};
  const chainable = [
    'leftJoinAndSelect',
    'innerJoin',
    'leftJoin',
    'where',
    'andWhere',
    'orderBy',
    'addOrderBy',
    'select',
    'addSelect',
    'groupBy',
    'addGroupBy',
    'setParameter',
    'setParameters',
    'skip',
    'take',
    'offset',
    'limit',
  ];
  for (const method of chainable) {
    qb[method] = jest.fn().mockReturnValue(qb);
  }
  qb.getManyAndCount = jest.fn().mockResolvedValue([[], 0]);
  qb.getMany = jest.fn().mockResolvedValue([]);
  qb.getCount = jest.fn().mockResolvedValue(0);
  qb.getRawOne = jest.fn().mockResolvedValue({ cnt: '0' });
  qb.getRawMany = jest.fn().mockResolvedValue([]);
  return qb;
};

describe('BillsService', () => {
  let service: BillsService;
  let billsRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let paymentRefundsRepo: RepoMock;
  let depositService: { listByBillId: jest.Mock; remove: jest.Mock };
  let qb: ReturnType<typeof createQbMock>;

  beforeEach(async () => {
    billsRepo = createRepoMock();
    paymentsRepo = createRepoMock();
    paymentRefundsRepo = createRepoMock();
    paymentRefundsRepo.find.mockResolvedValue([]);
    depositService = {
      listByBillId: jest.fn().mockResolvedValue([]),
      remove: jest.fn(),
    };

    qb = createQbMock();

    const repoMap = new Map<unknown, RepoMock>([
      [BillAudit, createRepoMock()],
      [Bill, billsRepo],

      [PaymentAllocation, paymentsRepo],
      [PaymentRefund, paymentRefundsRepo],
    ]);
    billsRepo.createQueryBuilder.mockReturnValue(qb);
    const dataSource = {
      getRepository: jest.fn((entity) => repoMap.get(entity)),
      transaction: jest.fn((cb: (manager: unknown) => unknown) =>
        cb({ getRepository: (entity: unknown) => repoMap.get(entity) }),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillsService,
        { provide: DataSource, useValue: dataSource },
        { provide: DepositService, useValue: depositService },
        {
          provide: LeaseBillingCursorService,
          useValue: { advance: jest.fn(), resetIfAfter: jest.fn() },
        },
      ],
    }).compile();
    service = module.get(BillsService);
  });

  describe('list', () => {
    it('返回账单列表（含房间、租客、条目、收款，附派生 isOverdue）', async () => {
      const bill = {
        id: 'b1',
        dueDate: '2099-01-01',
        status: BillStatus.UNPAID,
        totalAmount: 100,
        paidAmount: 0,
      };
      qb.getCount.mockResolvedValue(1);
      qb.getRawMany.mockResolvedValue([{ id: 'b1' }]);
      qb.getMany.mockResolvedValue([bill]);
      const result = await service.list({});
      expect(billsRepo.createQueryBuilder).toHaveBeenCalledWith('bill');
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0]).toMatchObject({ id: 'b1', isOverdue: false });
    });

    it('按状态过滤', async () => {
      await service.list({ status: BillStatus.UNPAID });
      expect(qb.andWhere).toHaveBeenCalledWith('bill.status = :status', {
        status: BillStatus.UNPAID,
      });
    });

    it('未结清待收包含部分收款，但不包含待抄表', async () => {
      await service.list({ status: BillStatus.UNPAID, unsettled: true });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'bill.status IN (:...receivableStatuses)',
        {
          receivableStatuses: [BillStatus.UNPAID, BillStatus.PARTIAL],
        },
      );
      expect(qb.andWhere).not.toHaveBeenCalledWith('bill.status = :status', {
        status: BillStatus.UNPAID,
      });
    });

    it('按未结清过滤（UNPAID + PARTIAL + PENDING）', async () => {
      await service.list({ unsettled: true });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'bill.status IN (:...unsettledStatuses)',
        {
          unsettledStatuses: [
            BillStatus.UNPAID,
            BillStatus.PARTIAL,
            BillStatus.PENDING,
          ],
        },
      );
    });

    it('按租约 / 公寓 / 关键词过滤', async () => {
      await service.list({
        leaseId: 'l1',
        apartmentId: 'a1',
        keyword: '101',
      });
      expect(qb.andWhere).toHaveBeenCalledWith('bill."leaseId" = :leaseId', {
        leaseId: 'l1',
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'room."apartmentId" = :apartmentId',
        { apartmentId: 'a1' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        '(room."roomNo" ILIKE :keyword OR tenant."name" ILIKE :keyword)',
        { keyword: '%101%' },
      );
    });

    it('关键词中的 LIKE 通配符会被转义', async () => {
      await service.list({ keyword: '10_%' });
      expect(qb.andWhere).toHaveBeenCalledWith(
        '(room."roomNo" ILIKE :keyword OR tenant."name" ILIKE :keyword)',
        { keyword: '%10\\_\\%%' },
      );
    });

    it('按交租日所属账期月份过滤', async () => {
      await service.list({ billingMonth: '2025-03' });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'COALESCE(statement."dueDate", bill."dueDate", bill."billingCycleStart") >= :periodStart AND COALESCE(statement."dueDate", bill."dueDate", bill."billingCycleStart") < :periodEnd',
        {
          periodStart: new Date('2025-03-01T00:00:00.000Z'),
          periodEnd: new Date('2025-04-01T00:00:00.000Z'),
        },
      );
    });

    it('逾期筛选：仅返回 dueDate 早于今天且未结清的账单', async () => {
      qb.getCount.mockResolvedValue(1);
      qb.getRawMany.mockResolvedValue([{ id: 'b1' }]);
      qb.getMany.mockResolvedValue([
        {
          id: 'b1',
          dueDate: '2000-01-01',
          status: BillStatus.UNPAID,
          totalAmount: 100,
          paidAmount: 30,
        },
      ]);
      const result = await service.list({ overdue: true });
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('bill.status IN (:...filterOpenStatuses)'),
        expect.objectContaining({
          filterOpenStatuses: [
            BillStatus.UNPAID,
            BillStatus.PARTIAL,
            BillStatus.PENDING,
          ],
        }),
      );
      expect(result.items.map((bill: { id: string }) => bill.id)).toEqual([
        'b1',
      ]);
      expect(result.items[0]).toMatchObject({ isOverdue: true });
    });

    it('排序：逾期在前，其余按截止日升序，id 兜底稳定分页', async () => {
      await service.list({});
      expect(qb.orderBy).toHaveBeenCalledWith('"overdueRank"', 'ASC');
      expect(qb.addOrderBy).toHaveBeenCalledWith(
        'statement.dueDate',
        'ASC',
        'NULLS LAST',
      );
      expect(qb.addOrderBy).toHaveBeenCalledWith('bill.id', 'ASC');
    });
  });

  describe('statusCounts', () => {
    it('返回各分段计数（待核实恒为 0），并应用筛选条件', async () => {
      qb.getRawOne.mockResolvedValueOnce({
        all: '10',
        overdue: '2',
        unpaid: '5',
        paid: '3',
      });
      const result = await service.statusCounts({ keyword: '101' });
      expect(qb.getRawOne).toHaveBeenCalledTimes(1);
      expect(qb.getCount).not.toHaveBeenCalled();
      expect(result).toEqual({
        all: 10,
        overdue: 2,
        unpaid: 5,
        unverified: 0,
        paid: 3,
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        '(room."roomNo" ILIKE :keyword OR tenant."name" ILIKE :keyword)',
        { keyword: '%101%' },
      );
    });
  });

  describe('leaseGroups', () => {
    it('无未结账单时直接返回空页', async () => {
      qb.getRawOne.mockResolvedValue({ cnt: '0' });
      const result = await service.leaseGroups({});
      expect(result).toEqual({ items: [], total: 0 });
      expect(qb.getRawMany).not.toHaveBeenCalled();
    });

    it('按分组排序键分页，汇总组内未结账单', async () => {
      qb.getRawOne.mockResolvedValue({ cnt: '2' });
      qb.getRawMany.mockResolvedValue([{ leaseId: 'l1' }, { leaseId: 'l2' }]);
      qb.getMany.mockResolvedValue([
        {
          id: 'b1',
          leaseId: 'l1',
          status: BillStatus.UNPAID,
          totalAmount: 2000,
          paidAmount: 500,
          dueDate: '2000-01-01', // 逾期
          billingDate: '1999-12-01',
          lease: {
            room: { roomNo: '101', apartment: { name: '幸福公寓' } },
            tenant: { name: '张三' },
          },
        },
        {
          id: 'b2',
          leaseId: 'l1',
          status: BillStatus.PENDING,
          totalAmount: 100,
          paidAmount: 0,
          dueDate: '2099-01-10',
          billingDate: '2099-01-01',
          lease: {
            room: { roomNo: '101', apartment: { name: '幸福公寓' } },
            tenant: { name: '张三' },
          },
        },
      ]);
      const result = await service.leaseGroups({ page: 1, pageSize: 20 });
      expect(result.total).toBe(2);
      expect(result.items).toHaveLength(2);

      const [g1, g2] = result.items;
      expect(g1).toMatchObject({
        leaseId: 'l1',
        roomNo: '101',
        apartmentName: '幸福公寓',
        tenantName: '张三',
        pendingCount: 1,
        totalRemaining: 1600,
        collectibleRemaining: 1600,
        hasOverdue: true,
        earliestDueDate: '2000-01-01',
      });
      expect(g1.unsettled.map((b) => b.id)).toEqual(['b1', 'b2']);
      expect(g2).toMatchObject({
        leaseId: 'l2',
        roomNo: '租约 l2',
        totalRemaining: 0,
        hasOverdue: false,
      });
      expect(g2.unsettled).toEqual([]);

      // 分组排序：逾期优先 → 逾期截止日升序 → 最早截止日升序 → 租约 id 兜底
      expect(qb.orderBy).toHaveBeenCalledWith('"hasOverdue"', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith(
        '"overdueDue"',
        'ASC',
        'NULLS LAST',
      );
      expect(qb.offset).toHaveBeenCalledWith(0);
      expect(qb.limit).toHaveBeenCalledWith(20);
    });

    it('overdue=true 时只统计逾期账单', async () => {
      qb.getRawOne.mockResolvedValue({ cnt: '1' });
      qb.getRawMany.mockResolvedValue([{ leaseId: 'l1' }]);
      qb.getMany.mockResolvedValue([]);
      await service.leaseGroups({ overdue: true });
      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('statement."dueDate" < :groupToday'),
        expect.objectContaining({ groupToday: expect.any(Date) as Date }),
      );
    });

    it('负净额结算账单不拉低合计待收（钳制为非负）', async () => {
      qb.getRawOne.mockResolvedValue({ cnt: '1' });
      qb.getRawMany.mockResolvedValue([{ leaseId: 'l1' }]);
      qb.getMany.mockResolvedValue([
        {
          id: 'b1',
          leaseId: 'l1',
          status: BillStatus.UNPAID,
          totalAmount: 200,
          confirmedAmount: 200,
          paidAmount: 0,
          dueDate: '2099-01-10',
          billingDate: '2099-01-01',
          lease: {
            room: { roomNo: '101', apartment: { name: '幸福公寓' } },
            tenant: { name: '张三' },
          },
        },
        {
          // 退租结算负净额（租客应得退付）：状态仍为 UNPAID，单余额为负
          id: 'b2',
          leaseId: 'l1',
          status: BillStatus.UNPAID,
          totalAmount: -500,
          confirmedAmount: -500,
          paidAmount: 0,
          dueDate: '2099-01-10',
          billingDate: '2099-01-01',
          lease: {
            room: { roomNo: '101', apartment: { name: '幸福公寓' } },
            tenant: { name: '张三' },
          },
        },
      ]);
      const result = await service.leaseGroups({ page: 1, pageSize: 20 });
      expect(result.items[0]).toMatchObject({
        totalRemaining: 200,
        collectibleRemaining: 200,
      });
    });
  });

  describe('pendingSummary', () => {
    it('汇总未结笔数/金额与今日到期笔数/金额', async () => {
      qb.getRawOne.mockResolvedValue({
        pendingCount: '3',
        pendingAmount: '1500.50',
        dueTodayCount: '1',
        dueTodayAmount: '800.25',
      });
      const result = await service.pendingSummary();
      expect(result).toEqual({
        pendingCount: 3,
        pendingAmount: 1500.5,
        dueTodayCount: 1,
        dueTodayAmount: 800.25,
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'bill.status IN (:...openStatuses)',
        {
          openStatuses: [
            BillStatus.UNPAID,
            BillStatus.PARTIAL,
            BillStatus.PENDING,
          ],
        },
      );
    });

    it('无未结账单时返回全零', async () => {
      qb.getRawOne.mockResolvedValue(undefined);
      const result = await service.pendingSummary();
      expect(result).toEqual({
        pendingCount: 0,
        pendingAmount: 0,
        dueTodayCount: 0,
        dueTodayAmount: 0,
      });
    });
  });

  describe('pendingByLease', () => {
    it('按租约聚合待收/可收与逾期标记', async () => {
      qb.getRawMany.mockResolvedValue([
        {
          leaseId: 'l1',
          pending: '1600',
          collectible: '1500',
          overdueDue: '2000-01-01',
        },
        {
          leaseId: 'l2',
          pending: '800',
          collectible: '800',
          overdueDue: null,
        },
      ]);
      const result = await service.pendingByLease();
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        leaseId: 'l1',
        pending: 1600,
        collectible: 1500,
        hasOverdue: true,
      });
      expect(result[0].overdueDays).toBeGreaterThan(0);
      expect(result[1]).toMatchObject({
        leaseId: 'l2',
        pending: 800,
        hasOverdue: false,
        overdueDays: 0,
      });
      expect(qb.groupBy).toHaveBeenCalledWith('bill."leaseId"');
    });
  });

  describe('overdueSummary', () => {
    it('汇总逾期单数与金额，按租客/公寓分组', async () => {
      qb.getRawMany.mockResolvedValue([
        {
          tenantId: 't1',
          tenantName: '张三',
          apartmentId: 'a1',
          apartmentName: '阳光公寓',
          count: '2',
          leaseCount: '1',
          amount: '70',
        },
        {
          tenantId: 't2',
          tenantName: '李四',
          apartmentId: 'a1',
          apartmentName: '阳光公寓',
          count: '1',
          leaseCount: '1',
          amount: '50',
        },
      ]);
      const summary = await service.overdueSummary();
      expect(summary.totalCount).toBe(3);
      expect(summary.leaseCount).toBe(2);
      expect(summary.totalAmount).toBe(120); // 70 + 50
      expect(summary.byTenant).toHaveLength(2);
      expect(summary.byApartment).toHaveLength(1);
      expect(summary.byApartment[0]).toMatchObject({
        apartmentId: 'a1',
        apartmentName: '阳光公寓',
        count: 3,
        amount: 120,
      });
    });
  });

  describe('getById', () => {
    it('账单不存在时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(service.getById('b9')).rejects.toThrow(NotFoundException);
    });

    it('账单详情按原收款总额扣除历史退款，已冲正收款不可退款', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        dueDate: null,
        status: BillStatus.PARTIAL,
        totalAmount: 100,
        paidAmount: 40,
        confirmedAmount: 100,
        items: [],
        lease: { importHandover: null },
        allocations: [
          {
            amount: 40,
            discountAmount: 0,
            payment: {
              id: 'p1',
              amount: 100,
              reversedAt: null,
            },
          },
          {
            amount: 10,
            discountAmount: 0,
            payment: {
              id: 'p2',
              amount: 25,
              reversedAt: new Date(),
            },
          },
        ],
      });
      paymentRefundsRepo.find.mockResolvedValue([
        { paymentId: 'p1', amount: 35 },
      ]);

      const result = await service.getById('b1');

      expect(result.payments).toEqual([
        expect.objectContaining({ id: 'p1', amount: 40, refundableAmount: 65 }),
        expect.objectContaining({ id: 'p2', amount: 10, refundableAmount: 0 }),
      ]);
    });
  });

  describe('writeOff', () => {
    it('部分收款后允许核销剩余尾款', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PARTIAL,
        totalAmount: 1000,
        confirmedAmount: 1000,
        paidAmount: 400,
        revision: 2,
        lease: { importHandover: null },
      });

      await service.writeOff('b1', '剩余尾款无法收回', 'u1');

      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.WRITTEN_OFF,
        revision: 3,
      });
    });
  });

  describe('void', () => {
    it('作废保留条目和金额、状态置 VOID、未支付押金删除', async () => {
      const before = {
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 0,
      };
      billsRepo.findOne
        .mockResolvedValueOnce(before) // 加锁查询
        .mockResolvedValueOnce(before) // 加载租约关系
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.VOID,
          totalAmount: 0,
          paidAmount: 0,
          items: [],
        });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd1',
          billId: 'b1',
          status: DepositStatus.UNPAID,
        },
      ]);
      await service.void('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.VOID,
        revision: 1,
      });
      expect(depositService.remove).toHaveBeenCalledWith(
        'd1',
        expect.anything(),
      );
    });

    it('押金已支付时不删除押金记录', async () => {
      const before = {
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 0,
      };
      billsRepo.findOne
        .mockResolvedValueOnce(before)
        .mockResolvedValueOnce(before)
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.VOID,
          totalAmount: 0,
          paidAmount: 0,
          items: [],
        });
      depositService.listByBillId.mockResolvedValue([
        {
          id: 'd1',
          billId: 'b1',
          status: DepositStatus.PAID,
        },
      ]);
      await service.void('b1');
      expect(depositService.remove).not.toHaveBeenCalled();
    });

    it('已作废或有实收的已结清账单不允许作废', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.VOID,
        totalAmount: 0,
        paidAmount: 0,
      });
      await expect(service.void('b1')).rejects.toThrow(BadRequestException);
      billsRepo.findOne.mockResolvedValue({
        id: 'b2',
        status: BillStatus.PAID,
        totalAmount: 100,
        paidAmount: 100,
      });
      await expect(service.void('b2')).rejects.toThrow(BadRequestException);
    });

    it('零金额的已结清账单允许作废', async () => {
      const before = {
        id: 'b1',
        status: BillStatus.PAID,
        totalAmount: 0,
        paidAmount: 0,
      };
      billsRepo.findOne
        .mockResolvedValueOnce(before)
        .mockResolvedValueOnce(before)
        .mockResolvedValue({
          id: 'b1',
          status: BillStatus.VOID,
          totalAmount: 0,
          paidAmount: 0,
          items: [],
        });
      depositService.listByBillId.mockResolvedValue([]);
      await service.void('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.VOID,
        revision: 1,
      });
    });

    it('部分收款后状态仍为 UNPAID 的账单不允许作废', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 500,
      });
      paymentsRepo.existsBy.mockResolvedValue(true);
      await expect(service.void('b1')).rejects.toThrow(
        '该账单存在已收 ¥500.00（含期初已收），不能作废；请先调整已收',
      );
    });

    it('存在期初已收（无流水）的账单不允许作废', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 300,
      });
      await expect(service.void('b1')).rejects.toThrow(
        '该账单存在已收 ¥300.00（含期初已收），不能作废；请先调整已收',
      );
    });

    it('完整冲正后净已收为零时允许作废并保留历史流水', async () => {
      const before = {
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 1000,
        paidAmount: 0,
        revision: 0,
      };
      billsRepo.findOne.mockResolvedValue(before);
      paymentsRepo.existsBy.mockResolvedValue(true);
      depositService.listByBillId.mockResolvedValue([]);

      await service.void('b1');

      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.VOID,
        revision: 1,
      });
    });
  });
});
