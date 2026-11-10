import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ApartmentsService } from '../../apartments';
import { ExpenseEngineService } from '../../expenses';
import { Lease } from '../../leases/entities/lease.entity';
import { RenewMasterLeaseDto } from '../dto/renew-master-lease.dto';
import { LandlordDepositTransactionType } from '../entities/landlord-deposit-transaction.entity';
import {
  MasterLease,
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { RenewMasterLeaseService } from './renew-master-lease.service';

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

type MasterLeaseRepoMock = {
  save: jest.Mock;
  create: jest.Mock;
  update: jest.Mock;
  findOne: jest.Mock;
};

describe('RenewMasterLeaseService', () => {
  let service: RenewMasterLeaseService;
  let masterLeaseRepo: MasterLeaseRepoMock;
  let leaseRepo: { find: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let masterLeasesService: {
    getById: jest.Mock;
    activateMasterLeaseRecord: jest.Mock;
  };
  let landlordDepositService: {
    findByMasterLease: jest.Mock;
    recordTransaction: jest.Mock;
    create: jest.Mock;
  };
  let expenseEngine: {
    billExpensesUpTo: jest.Mock;
    createDepositExpense: jest.Mock;
  };
  let apartmentsService: { updateStatusFromMasterLease: jest.Mock };

  const oldLease = {
    id: 'ml1',
    apartmentId: 'a1',
    landlordId: 'll1',
    rentCycle: 'MONTHLY',
    rentAmount: 3000,
    depositAmount: 3000,
    waterUnitPrice: 4,
    powerUnitPrice: 0.8,
    startDate: utc('2025-01-01'),
    endDate: utc('2025-12-31'),
    status: MasterLeaseStatus.ACTIVE,
  } as unknown as MasterLease;

  const dto: RenewMasterLeaseDto = {
    endDate: '2026-12-31',
    rentAmount: 3200,
    waterUnitPrice: 4.2,
    powerUnitPrice: 0.85,
  };

  beforeEach(async () => {
    masterLeaseRepo = {
      create: jest.fn((data) => data),
      save: jest.fn((data) => Promise.resolve({ id: 'ml2', ...data })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      findOne: jest.fn().mockResolvedValue(oldLease),
    };
    leaseRepo = { find: jest.fn().mockResolvedValue([]) };
    const manager = {
      getRepository: (entity: unknown) => {
        if (entity === MasterLease) return masterLeaseRepo;
        if (entity === Lease) return leaseRepo;
        return undefined;
      },
    };
    dataSource = {
      transaction: jest.fn((cb: (m: unknown) => unknown) => cb(manager)),
    };
    masterLeasesService = {
      getById: jest.fn().mockResolvedValue(oldLease),
      activateMasterLeaseRecord: jest.fn((_manager, lease) =>
        Promise.resolve({ ...lease, status: MasterLeaseStatus.ACTIVE }),
      ),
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
      recordTransaction: jest.fn((input) =>
        Promise.resolve({ id: 'tx1', ...input }),
      ),
      create: jest.fn().mockResolvedValue({ id: 'd2', masterLeaseId: 'ml2' }),
    };
    expenseEngine = {
      billExpensesUpTo: jest.fn(),
      createDepositExpense: jest.fn(),
    };
    apartmentsService = { updateStatusFromMasterLease: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RenewMasterLeaseService,
        { provide: DataSource, useValue: dataSource },
        { provide: MasterLeasesService, useValue: masterLeasesService },
        { provide: ApartmentsService, useValue: apartmentsService },
        { provide: LandlordDepositService, useValue: landlordDepositService },
        { provide: ExpenseEngineService, useValue: expenseEngine },
      ],
    }).compile();
    service = module.get(RenewMasterLeaseService);
  });

  it('非生效合同（DRAFT/RENEWED/TERMINATED）不可续租', async () => {
    for (const status of [
      MasterLeaseStatus.DRAFT,
      MasterLeaseStatus.RENEWED,
      MasterLeaseStatus.TERMINATED,
    ]) {
      masterLeasesService.getById.mockResolvedValue({ ...oldLease, status });
      await expect(service.execute('ml1', dto)).rejects.toThrow(
        BadRequestException,
      );
    }
  });

  it('同一事务内：新合同 DRAFT（startDate=旧 endDate+1）→ 旧合同 RENEWED → 新合同激活', async () => {
    await service.execute('ml1', dto);

    expect(masterLeaseRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        apartmentId: 'a1',
        landlordId: 'll1',
        startDate: utc('2026-01-01'),
        endDate: utc('2026-12-31'),
        rentAmount: 3200,
        // 递增/免租不自动续接，缺省重置
        freeRentDays: 0,
        escalations: [],
        // 续租默认从衔接日起已交付
        deliveryDate: utc('2026-01-01'),
        deliveredAt: expect.any(Date),
        status: MasterLeaseStatus.DRAFT,
      }),
    );
    expect(masterLeaseRepo.update).toHaveBeenCalledWith(
      { id: 'ml1', status: expect.anything() },
      { status: MasterLeaseStatus.RENEWED },
    );
    expect(masterLeasesService.activateMasterLeaseRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'ml2' }),
    );
  });

  it('押金结转：旧押金 DEDUCT 转出 + 新合同押金 PAY 转入，互标对方 id', async () => {
    await service.execute('ml1', dto);

    expect(landlordDepositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        landlordDepositId: 'd1',
        type: LandlordDepositTransactionType.DEDUCT,
        amount: 3000,
        note: expect.stringContaining('ml2'),
      }),
      expect.anything(),
    );
    expect(landlordDepositService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        masterLeaseId: 'ml2',
        amount: 3000,
      }),
      expect.anything(),
    );
    expect(landlordDepositService.recordTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        landlordDepositId: 'd2',
        type: LandlordDepositTransactionType.PAY,
        amount: 3000,
        note: expect.stringContaining('ml1'),
      }),
      expect.anything(),
    );
    // 押金全额结转：无需新出押金应付账单（差额 0）
    expect(expenseEngine.createDepositExpense).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ml2' }),
      expect.anything(),
      { amount: 0 },
    );
    // 新合同首期应付
    expect(expenseEngine.billExpensesUpTo).toHaveBeenCalledWith('ml2', {
      manager: expect.anything(),
    });
  });

  it('旧押金无可结转余额时不记 DEDUCT，新押金也不记 PAY', async () => {
    landlordDepositService.findByMasterLease.mockResolvedValue({
      id: 'd1',
      masterLeaseId: 'ml1',
      amount: 3000,
      paidAmount: 0,
      deductedAmount: 0,
      refundedAmount: 0,
    });
    await service.execute('ml1', dto);
    expect(landlordDepositService.recordTransaction).not.toHaveBeenCalled();
    expect(landlordDepositService.create).toHaveBeenCalled();
  });

  it('续租返回新合同', async () => {
    masterLeasesService.getById
      .mockResolvedValueOnce(oldLease)
      .mockResolvedValueOnce({ id: 'ml2', status: MasterLeaseStatus.ACTIVE });
    const result = await service.execute('ml1', dto);
    expect(result).toEqual({ id: 'ml2', status: MasterLeaseStatus.ACTIVE });
  });

  it('房东直缴（LANDLORD_BILL）：水电单价可缺省，落库 mode 与单价 0', async () => {
    await service.execute('ml1', {
      endDate: '2026-12-31',
      rentAmount: 3200,
      utilityBillingMode: UtilityBillingMode.LANDLORD_BILL,
    });
    expect(masterLeaseRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        utilityBillingMode: UtilityBillingMode.LANDLORD_BILL,
        waterUnitPrice: 0,
        powerUnitPrice: 0,
      }),
    );
  });

  it('新拿房合同结束日早于有效分租时拒绝续租', async () => {
    leaseRepo.find.mockResolvedValue([
      { endDate: utc('2027-01-31'), status: 'ACTIVE' },
    ]);
    await expect(service.execute('ml1', dto)).rejects.toThrow(
      '拿房续租结束日不能早于有效分租结束日',
    );
    expect(masterLeaseRepo.save).not.toHaveBeenCalled();
  });

  it('存在不定期分租时要求先明确结束日', async () => {
    leaseRepo.find.mockResolvedValue([{ endDate: null, status: 'ACTIVE' }]);
    await expect(service.execute('ml1', dto)).rejects.toThrow(
      '存在不定期分租，请先明确租约结束日再续租',
    );
    expect(masterLeaseRepo.save).not.toHaveBeenCalled();
  });

  it('锁后发现旧合同已 RENEWED 时拒绝重复续租和押金结转', async () => {
    masterLeaseRepo.findOne.mockResolvedValue({
      ...oldLease,
      status: MasterLeaseStatus.RENEWED,
    });

    await expect(service.execute('ml1', dto)).rejects.toThrow(
      '仅生效中的拿房合同可以续租',
    );
    expect(masterLeaseRepo.save).not.toHaveBeenCalled();
    expect(landlordDepositService.recordTransaction).not.toHaveBeenCalled();
  });
});
