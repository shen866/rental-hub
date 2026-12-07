import { RenewLeaseService, LeasesService } from '../../leases';
import { MetersService } from '../../apartments';
import { Test } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { RoomLifecycleService } from '../../rental-properties';
import { BillingEngineService } from '../../bills';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';
import { DepositTransactionType } from '../../deposit-accounts/entities/deposit-transaction.entity';
import { DepositType } from '../../deposit-accounts/entities/deposit.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { DepositService } from '../../deposit-accounts';
import { SignTransferLeaseService } from './sign-transfer-lease.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

describe('SignTransferLeaseService', () => {
  let renewal: RenewLeaseService;
  let service: SignTransferLeaseService;
  let leaseRepo: {
    findOne: jest.Mock;
    findOneBy: jest.Mock;
    findBy: jest.Mock;
    find: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let manager: EntityManager;
  let leasesService: {
    applyRenewal: jest.Mock;
    assertSignable: jest.Mock;
    assertWithinMasterLease: jest.Mock;
    resolveLeaseTerms: jest.Mock;
  };
  let depositService: {
    findByLeaseId: jest.Mock;
    recordTransaction: jest.Mock;
    create: jest.Mock;
  };
  let roomLifecycle: { occupyRoomForLease: jest.Mock };
  let billingEngine: { billUpTo: jest.Mock; saveInitialReadings: jest.Mock };
  let oldLease: Lease;

  beforeEach(async () => {
    oldLease = {
      id: 'lease-1',
      roomId: 'room-1',
      masterLeaseId: 'master-1',
      tenantId: 'tenant-1',
      startDate: utc('2025-01-01'),
      endDate: utc('2025-12-31'),
      rentCycle: RentCycle.MONTHLY,
      paymentDay: 1,
      rentAmount: 3000,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      depositAmount: 3000,
      autoRenew: true,
      status: LeaseStatus.TERMINATED,
      terminatedAt: new Date(),
      room: { apartment: {} },
    } as Lease;
    leaseRepo = {
      findOne: jest.fn().mockResolvedValue(oldLease),
      findOneBy: jest.fn().mockResolvedValue(oldLease),
      findBy: jest.fn().mockResolvedValue([]),
      find: jest.fn().mockResolvedValue([]),
      create: jest.fn((value) => value),
      save: jest.fn((value) => Promise.resolve({ id: 'lease-2', ...value })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    manager = {
      getRepository: jest.fn((entity: unknown) =>
        entity === MasterLease
          ? {
              findOne: jest.fn().mockResolvedValue({
                status: MasterLeaseStatus.ACTIVE,
              }),
            }
          : leaseRepo,
      ),
      query: jest.fn().mockResolvedValue([]),
    } as unknown as EntityManager;
    leasesService = {
      applyRenewal: jest.fn().mockResolvedValue(undefined),
      assertSignable: jest.fn().mockResolvedValue({
        room: { id: 'room-2' },
        masterLease: { id: 'master-2' } as MasterLease,
      }),
      assertWithinMasterLease: jest.fn().mockResolvedValue({ id: 'master-1' }),
      resolveLeaseTerms: jest.fn(() => ({
        rentAmount: 3000,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
      })),
    };
    depositService = {
      findByLeaseId: jest.fn().mockResolvedValue([
        {
          id: 'deposit-room',
          leaseId: oldLease.id,
          type: DepositType.ROOM,
          paidAmount: 3000,
          deductedAmount: 500,
          refundedAmount: 0,
        },
        {
          id: 'deposit-key',
          leaseId: oldLease.id,
          type: DepositType.KEY,
          paidAmount: 100,
          deductedAmount: 0,
          refundedAmount: 0,
        },
      ]),
      recordTransaction: jest.fn().mockResolvedValue({}),
      create: jest.fn((input) =>
        Promise.resolve({
          id: input.type === DepositType.ROOM ? 'new-room' : 'new-key',
        }),
      ),
    };
    roomLifecycle = {
      occupyRoomForLease: jest.fn().mockResolvedValue(undefined),
    };
    billingEngine = {
      saveInitialReadings: jest.fn(),
      billUpTo: jest.fn().mockResolvedValue([]),
    };
    const dataSource = {
      manager: { getRepository: jest.fn(() => leaseRepo) },
      transaction: jest.fn((callback: (manager: EntityManager) => unknown) =>
        callback(manager),
      ),
    };
    const module = await Test.createTestingModule({
      providers: [
        RenewLeaseService,
        SignTransferLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeasesService, useValue: leasesService },
        { provide: DepositService, useValue: depositService },
        { provide: RoomLifecycleService, useValue: roomLifecycle },
        { provide: MetersService, useValue: billingEngine },
        { provide: BillingEngineService, useValue: billingEngine },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    renewal = module.get(RenewLeaseService);
    service = module.get(SignTransferLeaseService);
  });

  it('换租按实际退租次日签约，预定目标房并结转可用押金而不退付', async () => {
    const result = await service.signTransferLease(
      'lease-1',
      {
        targetRoomId: 'room-2',
        initialWaterReading: 15.5,
        initialPowerReading: 80,
        startDate: '2025-03-16',
        endDate: '2026-03-15',
      },
      'operator-1',
      manager,
    );

    expect(leaseRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        roomId: 'room-2',
        masterLeaseId: 'master-2',
        tenantId: 'tenant-1',
        startDate: utc('2025-03-16'),
        endDate: utc('2026-03-15'),
        status: LeaseStatus.ACTIVE,
        reservedUntil: null,
      }),
    );
    expect(roomLifecycle.occupyRoomForLease).toHaveBeenCalledWith(
      manager,
      'room-2',
      utc('2025-03-16'),
      utc('2026-03-15'),
    );
    expect(depositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'deposit-room',
        type: DepositTransactionType.DEDUCT,
        amount: 2500,
      }),
      manager,
    );
    expect(depositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'new-room',
        type: DepositTransactionType.CHARGE,
        amount: 2500,
      }),
      manager,
    );
    expect(depositService.recordTransaction).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: DepositTransactionType.REFUND }),
      expect.anything(),
    );
    expect(billingEngine.billUpTo).toHaveBeenCalledWith('lease-2', { manager });
    expect(result).toEqual({
      leaseId: 'lease-2',
      carried: [{ type: DepositType.ROOM, amount: 2500 }],
    });
  });

  it('未另约房租押金时，部分结转后新台账沿用合同应收额', async () => {
    await service.signTransferLease(
      'lease-1',
      {
        targetRoomId: 'room-2',
        initialWaterReading: 15.5,
        initialPowerReading: 80,
        startDate: '2025-03-16',
        endDate: '2026-03-15',
      },
      'operator-1',
      manager,
    );
    expect(depositService.create).toHaveBeenCalledWith(
      { leaseId: 'lease-2', type: DepositType.ROOM, amount: 3000 },
      manager,
    );
    expect(depositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'new-room',
        type: DepositTransactionType.CHARGE,
        amount: 2500,
      }),
      manager,
    );
  });

  it('换房省略新条款时沿用生效的水电单价、付款日及附加费', async () => {
    oldLease.rentChanges = [
      {
        id: 'change',
        operatorId: 'operator',
        effectiveDate: '2025-02-01',
        termsVersionIds: [oldLease.id],
        reason: '确认新约定',
        waterUnitPrice: 5,
        powerUnitPrice: 1.2,
        paymentDay: 9,
        fees: [{ name: '管理费', amount: 80 }],
      },
    ];
    leaseRepo.findBy.mockResolvedValue([{ name: '管理费', amount: 50 }]);
    leasesService.resolveLeaseTerms.mockImplementation((terms) => terms);
    await service.signTransferLease(
      oldLease.id,
      {
        targetRoomId: 'room-2',
        initialWaterReading: 0,
        initialPowerReading: 0,
        startDate: '2025-03-16',
        endDate: '2026-03-15',
      },
      'operator',
      manager,
    );
    expect(leaseRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        waterUnitPrice: 5,
        powerUnitPrice: 1.2,
        paymentDay: 9,
      }),
    );
    expect(leaseRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseId: 'lease-2',
        name: '管理费',
        amount: 80,
      }),
    );
  });

  it('原房续约保持合同 id，不创建新合同或结转押金', async () => {
    oldLease.status = LeaseStatus.ACTIVE;
    const result = await renewal.execute(
      'lease-1',
      { endDate: '2026-12-31' },
      'operator-1',
    );
    expect(result).toEqual({ leaseId: 'lease-1', carried: [] });
    expect(leasesService.applyRenewal).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({ endDate: '2026-12-31' }),
      'operator-1',
    );
    expect(leaseRepo.save).not.toHaveBeenCalled();
    expect(depositService.recordTransaction).not.toHaveBeenCalled();
    expect(billingEngine.billUpTo).not.toHaveBeenCalled();
    expect(roomLifecycle.occupyRoomForLease).not.toHaveBeenCalled();
  });

  it('原单元尚未完成现场结算时拒绝换租', async () => {
    oldLease.status = LeaseStatus.ACTIVE;

    await expect(
      service.signTransferLease(
        'lease-1',
        {
          targetRoomId: 'room-2',
          initialWaterReading: 15.5,
          initialPowerReading: 80,
          startDate: '2025-03-16',
          endDate: '2026-03-15',
        },
        'operator-1',
        manager,
      ),
    ).rejects.toThrow('换租前必须先完成原单元现场结算');
    expect(leaseRepo.save).not.toHaveBeenCalled();
  });

  it('原合同续约失败时不生成新合同或押金流水', async () => {
    oldLease.status = LeaseStatus.ACTIVE;
    leasesService.applyRenewal.mockRejectedValue(
      new Error('租约状态已变化，请刷新后重试'),
    );
    await expect(
      renewal.execute('lease-1', { endDate: '2026-12-31' }, 'operator-1'),
    ).rejects.toThrow('租约状态已变化，请刷新后重试');
    expect(leaseRepo.save).not.toHaveBeenCalled();
    expect(depositService.recordTransaction).not.toHaveBeenCalled();
  });
});
