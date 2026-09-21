import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../../apartments';
import { ExpenseEngineService } from '../../expenses';
import { SignMasterLeaseDto } from '../dto/sign-master-lease.dto';
import { MasterLeaseStatus } from '../entities/master-lease.entity';
import { RentCycle } from '../../leases/entities/lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { SignMasterLeaseService } from './sign-master-lease.service';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

describe('SignMasterLeaseService', () => {
  let service: SignMasterLeaseService;
  let manager: object;
  let dataSource: { transaction: jest.Mock };
  let masterLeasesService: {
    assertSignable: jest.Mock;
    createMasterLeaseRecord: jest.Mock;
    getById: jest.Mock;
  };
  let apartmentsService: {
    setCurrentMasterLease: jest.Mock;
    updateStatusFromMasterLease: jest.Mock;
  };
  let landlordDepositService: { create: jest.Mock };
  let expenseEngine: {
    billExpensesUpTo: jest.Mock;
    createDepositExpense: jest.Mock;
  };

  const dto: SignMasterLeaseDto = {
    apartmentId: 'a1',
    landlordId: 'll1',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
    rentCycle: RentCycle.MONTHLY,
    rentAmount: 3000,
    depositAmount: 3000,
    waterUnitPrice: 4,
    powerUnitPrice: 0.8,
  };

  beforeEach(async () => {
    manager = {};
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    masterLeasesService = {
      assertSignable: jest.fn(),
      createMasterLeaseRecord: jest.fn(),
      getById: jest.fn(),
    };
    apartmentsService = {
      setCurrentMasterLease: jest.fn(),
      updateStatusFromMasterLease: jest.fn(),
    };
    landlordDepositService = { create: jest.fn() };
    expenseEngine = {
      billExpensesUpTo: jest.fn(),
      createDepositExpense: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SignMasterLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: LandlordDepositService, useValue: landlordDepositService },
        { provide: ExpenseEngineService, useValue: expenseEngine },
        { provide: OutboxPublisher, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(SignMasterLeaseService);
  });

  it('DRAFT 签约：只落合同，不产生押金/应付联动', async () => {
    masterLeasesService.createMasterLeaseRecord.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      status: MasterLeaseStatus.DRAFT,
    });
    masterLeasesService.getById.mockResolvedValue({
      id: 'ml1',
      status: MasterLeaseStatus.DRAFT,
    });

    const result = await service.execute(dto);

    expect(masterLeasesService.assertSignable).toHaveBeenCalledWith(dto);
    expect(apartmentsService.setCurrentMasterLease).not.toHaveBeenCalled();
    expect(landlordDepositService.create).not.toHaveBeenCalled();
    expect(expenseEngine.createDepositExpense).not.toHaveBeenCalled();
    expect(expenseEngine.billExpensesUpTo).not.toHaveBeenCalled();
    expect(result.status).toBe(MasterLeaseStatus.DRAFT);
  });

  it('ACTIVE 签约：写入当前合同指针 → 建付房东押金 → 出首期应付', async () => {
    const activeLease = {
      id: 'ml1',
      apartmentId: 'a1',
      depositAmount: 3000,
      status: MasterLeaseStatus.ACTIVE,
    };
    masterLeasesService.createMasterLeaseRecord.mockResolvedValue(activeLease);
    masterLeasesService.getById.mockResolvedValue(activeLease);

    await service.execute({ ...dto, status: MasterLeaseStatus.ACTIVE });

    expect(apartmentsService.setCurrentMasterLease).toHaveBeenCalledWith(
      'a1',
      'ml1',
      manager,
    );
    expect(apartmentsService.updateStatusFromMasterLease).toHaveBeenCalledWith(
      activeLease,
      manager,
    );
    expect(landlordDepositService.create).toHaveBeenCalledWith(
      {
        masterLeaseId: 'ml1',
        amount: 3000,
      },
      manager,
    );
    expect(expenseEngine.createDepositExpense).toHaveBeenCalledWith(
      activeLease,
      manager,
    );
    expect(expenseEngine.billExpensesUpTo).toHaveBeenCalledWith('ml1', {
      manager,
    });
  });

  it('押金为 0 时不建押金记录', async () => {
    masterLeasesService.createMasterLeaseRecord.mockResolvedValue({
      id: 'ml1',
      apartmentId: 'a1',
      depositAmount: 0,
      status: MasterLeaseStatus.ACTIVE,
    });
    masterLeasesService.getById.mockResolvedValue({ id: 'ml1' });

    await service.execute({ ...dto, status: MasterLeaseStatus.ACTIVE });

    expect(landlordDepositService.create).not.toHaveBeenCalled();
    expect(expenseEngine.createDepositExpense).not.toHaveBeenCalled();
    expect(expenseEngine.billExpensesUpTo).toHaveBeenCalled();
  });
});
