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
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
  delete: jest.fn(),
});

describe('BillsService', () => {
  let service: BillsService;
  let billsRepo: RepoMock;
  let billItemsRepo: RepoMock;
  let paymentsRepo: RepoMock;
  let depositService: { findByBillId: jest.Mock; remove: jest.Mock };

  beforeEach(async () => {
    billsRepo = createRepoMock();
    billItemsRepo = createRepoMock();
    paymentsRepo = createRepoMock();
    depositService = { findByBillId: jest.fn(), remove: jest.fn() };

    const repoMap = new Map<unknown, RepoMock>([
      [Bill, billsRepo],
      [BillItem, billItemsRepo],
      [Payment, paymentsRepo],
    ]);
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
    it('按组织返回账单列表（含房间、条目、收款）', async () => {
      billsRepo.find.mockResolvedValue([{ id: 'b1' }]);
      const result = await service.list('org1');
      expect(billsRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: 'org1' },
          relations: { lease: { room: true }, items: true, payments: true },
        }),
      );
      expect(result).toHaveLength(1);
    });

    it('按状态过滤', async () => {
      billsRepo.find.mockResolvedValue([]);
      await service.list('org1', BillStatus.UNPAID);
      expect(billsRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: 'org1', status: BillStatus.UNPAID },
        }),
      );
    });
  });

  describe('getById', () => {
    it('账单不存在或不属于该组织时抛出 404', async () => {
      billsRepo.findOne.mockResolvedValue(null);
      await expect(service.getById('org1', 'b9')).rejects.toThrow(
        NotFoundException,
      );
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
      await service.void('org1', 'b1');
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
      await service.void('org1', 'b1');
      expect(depositService.remove).not.toHaveBeenCalled();
    });

    it('已作废或有实收的已结清账单不允许作废', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.VOID,
        totalAmount: 0,
        paidAmount: 0,
      });
      await expect(service.void('org1', 'b1')).rejects.toThrow(
        BadRequestException,
      );
      billsRepo.findOne.mockResolvedValue({
        id: 'b2',
        status: BillStatus.PAID,
        totalAmount: 100,
        paidAmount: 100,
      });
      await expect(service.void('org1', 'b2')).rejects.toThrow(
        BadRequestException,
      );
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
      await service.void('org1', 'b1');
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
      await expect(service.remove('org1', 'b1')).rejects.toThrow(
        BadRequestException,
      );
      billsRepo.findOne.mockResolvedValue({
        id: 'b2',
        status: BillStatus.PAID,
        totalAmount: 100,
        paidAmount: 100,
      });
      await expect(service.remove('org1', 'b2')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('删除时同时删除收款记录', async () => {
      billsRepo.findOne.mockResolvedValue({
        id: 'b1',
        status: BillStatus.PAID,
        totalAmount: 0,
        paidAmount: 0,
      });
      await service.remove('org1', 'b1');
      expect(paymentsRepo.delete).toHaveBeenCalledWith({ billId: 'b1' });
      expect(billsRepo.delete).toHaveBeenCalledWith('b1');
    });
  });
});
