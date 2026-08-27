import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { DepositType } from '../entities/deposit.entity';
import { LeaseStatus } from '../entities/lease.entity';
import { LeasesService } from './leases.service';
import { ActivateLeaseService } from './activate-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

describe('ActivateLeaseService', () => {
  let useCase: ActivateLeaseService;
  let manager: object;
  let dataSource: { transaction: jest.Mock };
  let leasesService: {
    assertActivatable: jest.Mock;
    activateLeaseRecord: jest.Mock;
    occupyRoom: jest.Mock;
    getById: jest.Mock;
  };
  let billingEngine: {
    createDepositBill: jest.Mock;
    countLeaseReadings: jest.Mock;
    saveInitialReadings: jest.Mock;
    generateLeaseBills: jest.Mock;
  };

  const draftLease = {
    id: 'lease1',
    roomId: 'room1',
    status: LeaseStatus.DRAFT,
    startDate: new Date('2025-01-01'),
    endDate: new Date('2025-12-31'),
    depositAmount: 2000,
    keyDepositAmount: 100,
    fees: [],
  };

  beforeEach(async () => {
    manager = {};
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    leasesService = {
      assertActivatable: jest.fn().mockResolvedValue({ lease: draftLease }),
      activateLeaseRecord: jest
        .fn()
        .mockResolvedValue({ ...draftLease, status: LeaseStatus.ACTIVE }),
      occupyRoom: jest.fn(),
      getById: jest.fn().mockResolvedValue({
        id: 'lease1',
        status: LeaseStatus.ACTIVE,
      }),
    };
    billingEngine = {
      createDepositBill: jest.fn(),
      countLeaseReadings: jest.fn().mockResolvedValue(0),
      saveInitialReadings: jest.fn(),
      generateLeaseBills: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivateLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeasesService, useValue: leasesService },
        { provide: BillingEngineService, useValue: billingEngine },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    useCase = module.get(ActivateLeaseService);
  });

  it('激活：置 ACTIVE、建押金账单、无读数按 0 补齐、占房、生成首期账单', async () => {
    const result = await useCase.execute('lease1');

    expect(leasesService.assertActivatable).toHaveBeenCalledWith(
      'lease1',
    );
    expect(leasesService.activateLeaseRecord).toHaveBeenCalledWith(
      manager,
      draftLease,
    );
    expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'lease1', status: LeaseStatus.ACTIVE }),
      DepositType.ROOM,
      2000,
      manager,
    );
    expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'lease1', status: LeaseStatus.ACTIVE }),
      DepositType.KEY,
      100,
      manager,
    );
    expect(billingEngine.countLeaseReadings).toHaveBeenCalledWith(
      'lease1',
      manager,
    );
    expect(billingEngine.saveInitialReadings).toHaveBeenCalledWith(
      expect.objectContaining({ status: LeaseStatus.ACTIVE }),
      0,
      0,
      manager,
    );
    expect(leasesService.occupyRoom).toHaveBeenCalledWith(manager, 'room1');
    expect(billingEngine.generateLeaseBills).toHaveBeenCalledWith(
      expect.objectContaining({ status: LeaseStatus.ACTIVE }),
      { onlyCurrentPeriod: true },
      manager,
    );
    expect(leasesService.getById).toHaveBeenCalledWith('lease1');
    expect(result).toEqual({ id: 'lease1', status: LeaseStatus.ACTIVE });
  });

  it('已有读数时不重复补齐', async () => {
    billingEngine.countLeaseReadings.mockResolvedValue(2);
    await useCase.execute('lease1');
    expect(billingEngine.saveInitialReadings).not.toHaveBeenCalled();
  });
});
