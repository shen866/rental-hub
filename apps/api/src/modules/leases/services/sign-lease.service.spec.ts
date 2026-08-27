import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { BillingEngineService } from '../../bills/services/billing-engine.service';
import { CreateLeaseDto } from '../dto/create-lease.dto';
import { DepositType } from '../entities/deposit.entity';
import { LeaseStatus, RentCycle } from '../entities/lease.entity';
import { LeasesService } from './leases.service';
import { SignLeaseService } from './sign-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

describe('SignLeaseService', () => {
  let useCase: SignLeaseService;
  let manager: object;
  let dataSource: { transaction: jest.Mock };
  let leasesService: {
    assertSignable: jest.Mock;
    createLeaseRecord: jest.Mock;
    occupyRoom: jest.Mock;
    getById: jest.Mock;
  };
  let billingEngine: {
    createDepositBill: jest.Mock;
    saveInitialReadings: jest.Mock;
    generateLeaseBills: jest.Mock;
  };

  const baseDto: CreateLeaseDto = {
    roomId: 'room1',
    tenantId: 'tenant1',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
    rentCycle: RentCycle.MONTHLY,
    rentAmount: 1000,
    waterUnitPrice: 5,
    powerUnitPrice: 1,
  };

  beforeEach(async () => {
    manager = {};
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    leasesService = {
      assertSignable: jest.fn().mockResolvedValue({ room: { id: 'room1' } }),
      createLeaseRecord: jest.fn(),
      occupyRoom: jest.fn(),
      getById: jest.fn().mockResolvedValue({ id: 'lease1' }),
    };
    billingEngine = {
      createDepositBill: jest.fn(),
      saveInitialReadings: jest.fn(),
      generateLeaseBills: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SignLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: LeasesService, useValue: leasesService },
        { provide: BillingEngineService, useValue: billingEngine },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    useCase = module.get(SignLeaseService);
  });

  it('DRAFT 签约：只写租约，不触发押金/抄表/占房/账单', async () => {
    leasesService.createLeaseRecord.mockResolvedValue({
      lease: { id: 'lease1', status: LeaseStatus.DRAFT },
      fees: [],
    });
    const result = await useCase.execute({
      ...baseDto,
      status: LeaseStatus.DRAFT,
    });

    expect(leasesService.assertSignable).toHaveBeenCalledWith(
      expect.objectContaining({ status: LeaseStatus.DRAFT }),
    );
    expect(leasesService.createLeaseRecord).toHaveBeenCalledWith(
      manager,
      expect.anything(),
    );
    expect(billingEngine.createDepositBill).not.toHaveBeenCalled();
    expect(billingEngine.saveInitialReadings).not.toHaveBeenCalled();
    expect(leasesService.occupyRoom).not.toHaveBeenCalled();
    expect(billingEngine.generateLeaseBills).not.toHaveBeenCalled();
    expect(leasesService.getById).toHaveBeenCalledWith('lease1');
    expect(result).toEqual({ id: 'lease1' });
  });

  it('ACTIVE 签约：按序编排押金账单、初始读数、占房、首期账单', async () => {
    const lease = {
      id: 'lease1',
      status: LeaseStatus.ACTIVE,
      depositAmount: 2000,
      keyDepositAmount: 100,
    };
    const fees = [{ id: 'f1', name: '管理费' }];
    leasesService.createLeaseRecord.mockResolvedValue({ lease, fees });

    await useCase.execute({
      ...baseDto,
      status: LeaseStatus.ACTIVE,
      roomDepositAmount: 2000,
      keyDepositAmount: 100,
      initialWaterReading: 10,
      initialPowerReading: 20,
    });

    expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
      lease,
      DepositType.ROOM,
      2000,
      manager,
    );
    expect(billingEngine.createDepositBill).toHaveBeenCalledWith(
      lease,
      DepositType.KEY,
      100,
      manager,
    );
    expect(billingEngine.saveInitialReadings).toHaveBeenCalledWith(
      lease,
      10,
      20,
      manager,
    );
    expect(leasesService.occupyRoom).toHaveBeenCalledWith(manager, 'room1');
    expect(billingEngine.generateLeaseBills).toHaveBeenCalledWith(
      { ...lease, fees },
      { onlyCurrentPeriod: true },
      manager,
    );
  });
});
