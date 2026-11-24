import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { ApartmentsService } from '../../apartments';
import { LandlordCheckoutService } from '../../checkouts';
import {
  Checkout,
  CheckoutStatus,
} from '../../checkouts/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import { MasterLeaseExpenseSettlementService } from '../../expenses';
import { LeaseQueryService } from '../../leases';
import { LeaseStatus } from '../../leases/entities/lease.entity';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import { TerminateMasterLeaseDto } from '../dto/terminate-master-lease.dto';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeaseLifecycleService } from './master-lease-lifecycle.service';
import { MasterLeasesService } from './master-leases.service';
import { SettleLandlordDepositService } from './settle-landlord-deposit.service';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

type RepoMock = {
  findOne: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  findOne: jest.fn(),
});

describe('TerminateMasterLeaseService', () => {
  let service: TerminateMasterLeaseService;
  let checkoutRepo: RepoMock;
  let settlementRepo: RepoMock;
  let masterLeaseRepo: RepoMock;
  let masterLeasesService: { getById: jest.Mock };
  let apartmentsService: { terminateApartment: jest.Mock };
  let landlordCheckout: {
    createInspectedCheckout: jest.Mock;
    createSettlementSnapshot: jest.Mock;
    settleCheckout: jest.Mock;
  };
  let leaseQueries: { findOccupyingByApartment: jest.Mock };
  let expenseSettlement: { settleUpToTermination: jest.Mock };
  let landlordDepositService: { findByMasterLease: jest.Mock };
  let settleDeposit: { execute: jest.Mock };
  let masterLeaseLifecycle: { completeTermination: jest.Mock };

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
    masterLeaseRepo.findOne.mockResolvedValue(masterLease);
    checkoutRepo.findOne.mockResolvedValue({
      id: 'c1',
      status: CheckoutStatus.SETTLED,
    });
    settlementRepo.findOne.mockResolvedValue({
      id: 's1',
      status: SettlementStatus.SETTLED,
    });
    const repoMap = new Map<unknown, RepoMock>([
      [Checkout, checkoutRepo],
      [Settlement, settlementRepo],
      [MasterLease, masterLeaseRepo],
    ]);
    const manager = {
      getRepository: (entity: unknown) => repoMap.get(entity),
    } as unknown as EntityManager;
    const dataSource = {
      getRepository: (entity: unknown) => repoMap.get(entity),
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };

    masterLeasesService = {
      getById: jest.fn().mockResolvedValue(masterLease),
    };
    apartmentsService = { terminateApartment: jest.fn() };
    landlordCheckout = {
      createInspectedCheckout: jest
        .fn()
        .mockResolvedValue({ id: 'c1', status: CheckoutStatus.INSPECTED }),
      createSettlementSnapshot: jest
        .fn()
        .mockResolvedValue({ id: 's1', status: SettlementStatus.SETTLED }),
      settleCheckout: jest.fn(),
    };
    leaseQueries = {
      findOccupyingByApartment: jest.fn().mockResolvedValue([]),
    };
    expenseSettlement = {
      settleUpToTermination: jest.fn().mockResolvedValue({
        outstanding: 400,
        utilityOutstanding: 200,
      }),
    };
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
    masterLeaseLifecycle = { completeTermination: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TerminateMasterLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: LandlordCheckoutService, useValue: landlordCheckout },
        { provide: LeaseQueryService, useValue: leaseQueries },
        {
          provide: MasterLeaseExpenseSettlementService,
          useValue: expenseSettlement,
        },
        { provide: LandlordDepositService, useValue: landlordDepositService },
        { provide: SettleLandlordDepositService, useValue: settleDeposit },
        {
          provide: MasterLeaseLifecycleService,
          useValue: masterLeaseLifecycle,
        },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(TerminateMasterLeaseService);
  });

  it('非生效合同不可退房', async () => {
    masterLeaseRepo.findOne.mockResolvedValue({
      ...masterLease,
      status: MasterLeaseStatus.TERMINATED,
    });
    await expect(service.execute('ml1', dto, 'u1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('清退任务重试时允许从 TERMINATING 继续', async () => {
    masterLeaseRepo.findOne.mockResolvedValue({
      ...masterLease,
      status: MasterLeaseStatus.ACTIVE,
      isTerminating: true,
    });
    await expect(service.execute('ml1', dto, 'u1')).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      service.execute('ml1', dto, 'u1', { allowTerminating: true }),
    ).resolves.toBeDefined();
  });

  it.each([
    LeaseStatus.ACTIVE,
    LeaseStatus.PENDING_PAYMENT,
    LeaseStatus.RENEWING,
    LeaseStatus.EXPIRED,
  ])('公寓存在 %s 占用租约时 409 并返回待处理列表', async (status) => {
    leaseQueries.findOccupyingByApartment.mockResolvedValue([
      {
        id: 'l1',
        roomId: 'r1',
        room: { roomNo: '101' },
        status,
        endDate: utc('2025-06-30'),
      },
    ]);
    const error = await service.execute('ml1', dto, 'u1').catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toEqual(
      expect.objectContaining({
        blockedLeases: [
          expect.objectContaining({ leaseId: 'l1', roomNo: '101', status }),
        ],
      }),
    );
    expect(landlordCheckout.createInspectedCheckout).not.toHaveBeenCalled();
  });

  it('退房全流程：验收单 → 应付结算 → 押金清算 → 结算快照 → 合同/公寓终止', async () => {
    const result = await service.execute('ml1', dto, 'u1');

    expect(landlordCheckout.createInspectedCheckout).toHaveBeenCalledWith(
      {
        masterLeaseId: 'ml1',
        inspectionNote: '墙面轻微污损',
        damageDeduction: 500,
      },
      expect.anything(),
    );
    expect(expenseSettlement.settleUpToTermination).toHaveBeenCalledWith(
      'ml1',
      { paymentAmount: 600, paymentMethod: PaymentMethod.BANK_TRANSFER },
      'u1',
      expect.anything(),
    );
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
    expect(landlordCheckout.createSettlementSnapshot).toHaveBeenCalledWith(
      {
        checkoutId: 'c1',
        masterLeaseId: 'ml1',
        damageDeduction: 500,
        outstanding: { outstanding: 400, utilityOutstanding: 200 },
        depositSettlement: { applied: 500, returned: 2500 },
      },
      expect.anything(),
    );
    expect(landlordCheckout.settleCheckout).toHaveBeenCalledWith(
      'c1',
      expect.anything(),
    );
    expect(masterLeaseLifecycle.completeTermination).toHaveBeenCalledWith(
      expect.anything(),
      'ml1',
    );
    expect(apartmentsService.terminateApartment).toHaveBeenCalledWith(
      'a1',
      expect.anything(),
      'ml1',
    );

    expect(result.masterLease).toBeDefined();
    expect(result.checkout.status).toBe(CheckoutStatus.SETTLED);
    expect(result.settlement.status).toBe(SettlementStatus.SETTLED);
  });

  it('无押金记录时跳过押金清算', async () => {
    landlordDepositService.findByMasterLease.mockResolvedValue(null);
    await service.execute('ml1', {}, 'u1');
    expect(settleDeposit.execute).not.toHaveBeenCalled();
    expect(landlordCheckout.createSettlementSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        depositSettlement: { applied: 0, returned: 0 },
      }),
      expect.anything(),
    );
  });
});
