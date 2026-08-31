import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../../apartments/apartments.service';
import {
  Apartment,
  ApartmentOperationStatus,
  ApartmentStatus,
} from '../../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import {
  Checkout,
  CheckoutStatus,
} from '../../checkouts/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import { ExpenseCategory } from '../../expenses/entities/expense-item.entity';
import { Expense } from '../../expenses/entities/expense.entity';
import { ExpenseEngineService } from '../../expenses/services/expense-engine.service';
import { ExpensePaymentsService } from '../../expenses/services/expense-payments.service';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { TerminateMasterLeaseDto } from '../dto/terminate-master-lease.dto';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { SettleLandlordDepositService } from './settle-landlord-deposit.service';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((data) => data),
  save: jest.fn((data) => Promise.resolve(data)),
  update: jest.fn(),
});

describe('TerminateMasterLeaseService', () => {
  let service: TerminateMasterLeaseService;
  let checkoutRepo: RepoMock;
  let settlementRepo: RepoMock;
  let masterLeaseRepo: RepoMock;
  let expenseRepo: RepoMock;
  let apartmentRepo: RepoMock;
  let roomRepo: RepoMock;
  let masterLeasesService: { getById: jest.Mock };
  let apartmentsService: { setCurrentMasterLease: jest.Mock };
  let leaseQueries: { findEffectiveByApartment: jest.Mock };
  let expenseEngine: { generateMasterLeaseExpenses: jest.Mock };
  let expensePayments: { recordMasterLeasePayment: jest.Mock };
  let landlordDepositService: { findByMasterLease: jest.Mock };
  let settleDeposit: { execute: jest.Mock };

  const masterLease = {
    id: 'ml1',
    apartmentId: 'a1',
    startDate: utc('2025-01-01'),
    endDate: utc('2025-12-31'),
    status: MasterLeaseStatus.ACTIVE,
  } as unknown as MasterLease;

  const dto: TerminateMasterLeaseDto = {
    inspectionNote: '墙面轻微污损',
    damageDeduction: 500,
    paymentAmount: 600,
    paymentMethod: PaymentMethod.BANK_TRANSFER,
    recoverMethod: PaymentMethod.BANK_TRANSFER,
  };

  beforeEach(async () => {
    checkoutRepo = createRepoMock();
    settlementRepo = createRepoMock();
    masterLeaseRepo = createRepoMock();
    expenseRepo = createRepoMock();
    roomRepo = createRepoMock();
    checkoutRepo.save.mockImplementation((data) =>
      Promise.resolve({ id: 'c1', ...data }),
    );
    settlementRepo.save.mockImplementation((data) =>
      Promise.resolve({ id: 's1', ...data }),
    );
    checkoutRepo.findOne.mockResolvedValue({
      id: 'c1',
      status: CheckoutStatus.SETTLED,
    });
    settlementRepo.findOne.mockResolvedValue({
      id: 's1',
      status: SettlementStatus.SETTLED,
    });
    // 退房后仍有 400 应付差额（200 为总表水电）
    expenseRepo.find.mockResolvedValue([
      {
        id: 'e1',
        totalAmount: 1000,
        paidAmount: 600,
        items: [
          { category: ExpenseCategory.RENT, amount: 800 },
          { category: ExpenseCategory.UTILITY, amount: 200 },
        ],
      },
    ]);

    apartmentRepo = createRepoMock();
    const repoMap = new Map<unknown, RepoMock>([
      [Checkout, checkoutRepo],
      [Settlement, settlementRepo],
      [MasterLease, masterLeaseRepo],
      [Expense, expenseRepo],
      [Apartment, apartmentRepo],
      [Room, roomRepo],
    ]);
    const manager = { getRepository: (entity: unknown) => repoMap.get(entity) };
    const dataSource = {
      getRepository: (entity: unknown) => repoMap.get(entity),
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };

    masterLeasesService = {
      getById: jest.fn().mockResolvedValue(masterLease),
    };
    apartmentsService = { setCurrentMasterLease: jest.fn() };
    leaseQueries = {
      findEffectiveByApartment: jest.fn().mockResolvedValue([]),
    };
    expenseEngine = { generateMasterLeaseExpenses: jest.fn() };
    expensePayments = { recordMasterLeasePayment: jest.fn() };
    landlordDepositService = {
      findByMasterLease: jest.fn().mockResolvedValue({
        id: 'd1',
        masterLeaseId: 'ml1',
        amount: 3000,
        paidAmount: 3000,
        deductedAmount: 0,
        refundedAmount: 0,
      }),
    };
    settleDeposit = { execute: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TerminateMasterLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: LeaseQueryService, useValue: leaseQueries },
        { provide: ExpenseEngineService, useValue: expenseEngine },
        { provide: ExpensePaymentsService, useValue: expensePayments },
        { provide: LandlordDepositService, useValue: landlordDepositService },
        { provide: SettleLandlordDepositService, useValue: settleDeposit },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(TerminateMasterLeaseService);
  });

  it('非生效合同不可退房', async () => {
    masterLeasesService.getById.mockResolvedValue({
      ...masterLease,
      status: MasterLeaseStatus.TERMINATED,
    });
    await expect(service.execute('ml1', dto, 'u1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('公寓存在生效租约时 409 并返回待清租约列表', async () => {
    leaseQueries.findEffectiveByApartment.mockResolvedValue([
      {
        id: 'l1',
        roomId: 'r1',
        room: { roomNo: '101' },
        status: 'ACTIVE',
        endDate: utc('2025-06-30'),
      },
    ]);
    const error = await service.execute('ml1', dto, 'u1').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({
        blockedLeases: [
          expect.objectContaining({ leaseId: 'l1', roomNo: '101' }),
        ],
      }),
    );
    expect(checkoutRepo.save).not.toHaveBeenCalled();
  });

  it('结清应付时必须指定付款方式', async () => {
    await expect(
      service.execute('ml1', { paymentAmount: 100 }, 'u1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('退房全流程：Checkout 流转 → 结清应付 → 押金清算 → SETTLED/TERMINATED → 清指针 → 防御性清 OCCUPIED', async () => {
    const result = await service.execute('ml1', dto, 'u1');

    // Checkout PENDING → INSPECTED → SETTLED
    expect(checkoutRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        masterLeaseId: 'ml1',
        status: CheckoutStatus.PENDING,
      }),
    );
    expect(checkoutRepo.update).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        status: CheckoutStatus.INSPECTED,
        inspectionNote: '墙面轻微污损',
        damageDeduction: 500,
      }),
    );
    expect(checkoutRepo.update).toHaveBeenCalledWith('c1', {
      status: CheckoutStatus.SETTLED,
    });

    // 补齐到期应付 + 现场付款分摊
    expect(expenseEngine.generateMasterLeaseExpenses).toHaveBeenCalledWith(
      masterLease,
      {},
      expect.anything(),
    );
    expect(expensePayments.recordMasterLeasePayment).toHaveBeenCalledWith(
      'ml1',
      'u1',
      { amount: 600, method: PaymentMethod.BANK_TRANSFER },
      expect.anything(),
    );

    // 押金清算：被扣 500 + 回收 2500
    expect(settleDeposit.execute).toHaveBeenCalledWith(
      'ml1',
      {
        deductAmount: 500,
        recoverAmount: 2500,
        recoverMethod: PaymentMethod.BANK_TRANSFER,
        note: '退房清算',
        operatorId: 'u1',
      },
      expect.anything(),
    );

    // Settlement 只读快照：未结差额转 outstandingAmount
    expect(settlementRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        checkoutId: 'c1',
        masterLeaseId: 'ml1',
        unpaidAmount: 400,
        utilityAmount: 200,
        damageAmount: 500,
        depositAppliedAmount: 500,
        depositReturnedAmount: 2500,
        outstandingAmount: 400,
        status: SettlementStatus.SETTLED,
      }),
    );

    // 合同 TERMINATED + 清当前合同指针 + 防御性清 OCCUPIED
    expect(masterLeaseRepo.update).toHaveBeenCalledWith(
      'ml1',
      expect.objectContaining({ status: MasterLeaseStatus.TERMINATED }),
    );
    expect(apartmentsService.setCurrentMasterLease).toHaveBeenCalledWith(
      'a1',
      null,
      expect.anything(),
    );
    expect(apartmentRepo.update).toHaveBeenCalledWith('a1', {
      status: ApartmentStatus.TERMINATED,
      operationStatus: ApartmentOperationStatus.NORMAL,
    });
    expect(roomRepo.update).toHaveBeenCalledWith(
      { apartmentId: 'a1', status: RoomStatus.OCCUPIED },
      { status: RoomStatus.VACANT },
    );

    expect(result.masterLease).toBeDefined();
    expect(result.checkout.status).toBe(CheckoutStatus.SETTLED);
    expect(result.settlement.status).toBe(SettlementStatus.SETTLED);
  });

  it('无押金记录时跳过押金清算', async () => {
    landlordDepositService.findByMasterLease.mockResolvedValue(null);
    await service.execute('ml1', {}, 'u1');
    expect(settleDeposit.execute).not.toHaveBeenCalled();
    expect(settlementRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        depositAppliedAmount: 0,
        depositReturnedAmount: 0,
      }),
    );
  });
});
