import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { BillsService } from './bills.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillItem } from '../entities/bill-item.entity';
import { Payment } from '../entities/payment.entity';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
  createQueryBuilder: jest.fn(),
});

describe('BillsService', () => {
  let service: BillsService;
  let billsRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let depositService: { findByBillId: jest.Mock; remove: jest.Mock };
  let qb: Record<string, jest.Mock>;

  beforeEach(async () => {
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    paymentsRepo = createRepoMock();
    depositService = { findByBillId: jest.fn(), remove: jest.fn() };

    qb = {
      leftJoinAndSelect: jest.fn(),
      orderBy: jest.fn(),
      andWhere: jest.fn(),
      skip: jest.fn(),
      take: jest.fn(),
      getManyAndCount: jest.fn(),
    };
    qb.leftJoinAndSelect.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.andWhere.mockReturnValue(qb);
    qb.skip.mockReturnValue(qb);
    qb.take.mockReturnValue(qb);
    qb.getManyAndCount.mockResolvedValue([[], 0]);

    const repoMap = new Map<unknown, RepoMock>([
      [Bill, billsRepo],
      [BillItem, billItemsRepo],
      [Payment, paymentsRepo],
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
      ],
    }).compile();
    service = module.get(BillsService);
  });

  describe('list', () => {
    it('返回账单列表（含房间、租客、条目、收款，附派生 isOverdue）', async () => {
      qb.getManyAndCount.mockResolvedValue([
        [
          {
            id: 'b1',
            dueDate: '2099-01-01',
            status: BillStatus.UNPAID,
            totalAmount: 100,
            paidAmount: 0,
          },
        ],
        1,
      ]);
      const result = await service.list();
      expect(billsRepo.createQueryBuilder).toHaveBeenCalledWith('bill');
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0]).toMatchObject({ id: 'b1', isOverdue: false });
    });

    it('按状态过滤', async () => {
      qb.getManyAndCount.mockResolvedValue([[], 0]);
      await service.list(BillStatus.UNPAID);
      expect(qb.andWhere).toHaveBeenCalledWith('bill.status = :status', {
        status: BillStatus.UNPAID,
      });
    });

    it('逾期筛选：仅返回 dueDate 早于今天且未结清的账单', async () => {
      qb.getManyAndCount.mockResolvedValue([
        [
          {
            id: 'b1',
            dueDate: '2000-01-01',
            status: BillStatus.UNPAID,
            totalAmount: 100,
            paidAmount: 30,
          },
        ],
        1,
      ]);
      const result = await service.list(undefined, true);
      expect(qb.andWhere).toHaveBeenCalledWith(
        'bill.status IN (:...openStatuses)',
        { openStatuses: [BillStatus.UNPAID, BillStatus.PENDING] },
      );
      expect(result.items.map((bill: { id: string }) => bill.id)).toEqual([
        'b1',
      ]);
      expect(result.items[0]).toMatchObject({ isOverdue: true });
    });
  });

  describe('overdueSummary', () => {
    it('汇总逾期单数与金额，按租客/公寓分组', async () => {
      billsRepo.find.mockResolvedValue([
        {
          id: 'b1',
          dueDate: '2000-01-01',
          status: BillStatus.UNPAID,
          totalAmount: 100,
          paidAmount: 30,
          lease: {
            tenantId: 't1',
            tenant: { name: '张三' },
            roomId: 'r1',
            room: { apartmentId: 'a1', apartment: { name: '阳光公寓' } },
          },
        },
        {
          id: 'b2',
          dueDate: '2000-01-01',
          status: BillStatus.UNPAID,
          totalAmount: 50,
          paidAmount: 0,
          lease: {
            tenantId: 't2',
            tenant: { name: '李四' },
            roomId: 'r2',
            room: { apartmentId: 'a1', apartment: { name: '阳光公寓' } },
          },
        },
      ]);
      const summary = await service.overdueSummary();
      expect(summary.totalCount).toBe(2);
      expect(summary.totalAmount).toBe(120); // 70 + 50
      expect(summary.byTenant).toHaveLength(2);
      expect(summary.byApartment).toHaveLength(1);
      expect(summary.byApartment[0]).toMatchObject({
        apartmentId: 'a1',
        apartmentName: '阳光公寓',
        count: 2,
        amount: 120,
      });
    });
  });

  describe('getById', () => {
    it('账单不存在时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(service.getById('b9')).rejects.toThrow(NotFoundException);
    });
  });

  describe('void', () => {
    it('作废：条目清零、状态置 VOID、未支付押金删除', async () => {
      billsRepo.findOne
        .mockResolvedValueOnce({ id: 'b1', status: BillStatus.UNPAID })
        .mockResolvedValue({ id: 'b1', status: BillStatus.VOID, items: [] });
      depositService.findByBillId.mockResolvedValue({
        id: 'd1',
        billId: 'b1',
        status: DepositStatus.UNPAID,
      });
      await service.void('b1');
      expect(billItemsRepo.update).toHaveBeenCalledWith(
        { billId: 'b1' },
        { amount: 0 },
      );
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
      expect(depositService.remove).toHaveBeenCalledWith(
        'd1',
        expect.anything(),
      );
    });

    it('押金已支付时不删除押金记录', async () => {
      billsRepo.findOne
        .mockResolvedValueOnce({ id: 'b1', status: BillStatus.UNPAID })
        .mockResolvedValue({ id: 'b1', status: BillStatus.VOID, items: [] });
      depositService.findByBillId.mockResolvedValue({
        id: 'd1',
        billId: 'b1',
        status: DepositStatus.PAID,
      });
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
      billsRepo.findOne
        .mockResolvedValueOnce({
          id: 'b1',
          status: BillStatus.PAID,
          totalAmount: 0,
          paidAmount: 0,
        })
        .mockResolvedValue({ id: 'b1', status: BillStatus.VOID, items: [] });
      depositService.findByBillId.mockResolvedValue(null);
      await service.void('b1');
      expect(billsRepo.update).toHaveBeenCalledWith('b1', {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
    });
  });

  describe('remove', () => {
    it('仅允许删除零额的 PAID / VOID 账单', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.UNPAID,
        totalAmount: 0,
        paidAmount: 0,
      });
      await expect(service.remove('b1')).rejects.toThrow(BadRequestException);
      billsRepo.findOne.mockResolvedValue({
        id: 'b2',
        status: BillStatus.PAID,
        totalAmount: 100,
        paidAmount: 100,
      });
      await expect(service.remove('b2')).rejects.toThrow(BadRequestException);
    });

    it('删除时同时删除收款记录', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PAID,
        totalAmount: 0,
        paidAmount: 0,
      });
      await service.remove('b1');
      expect(paymentsRepo.delete).toHaveBeenCalledWith({ billId: 'b1' });
      expect(billsRepo.delete).toHaveBeenCalledWith('b1');
    });
  });
});
