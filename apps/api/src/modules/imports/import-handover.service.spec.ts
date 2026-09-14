import { BadRequestException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import { BillCategory, BillItem } from '../bills/entities/bill-item.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { MeterType } from '../apartments/entities/meter.entity';
import { Lease, LeaseStatus, RentCycle } from '../leases/entities/lease.entity';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../leases/entities/deposit-transaction.entity';
import type { ImportHandover } from '../leases/entities/import-handover';
import { FeeType, LeaseFee } from '../leases/entities/lease-fee.entity';
import { ImportHandoverService } from './import-handover.service';
import type { ImportHandoverDto } from './dto/import-handover.dto';

const handover = (overrides: Partial<ImportHandover> = {}): ImportHandover => ({
  sourceName: '台账',
  leaseRef: 'L1',
  batchId: 'b1',
  cutoffDate: '2026-09-01',
  termType: '待核实',
  occupancy: '在住',
  rentKnown: true,
  cycleKnown: true,
  waterPriceKnown: true,
  powerPriceKnown: true,
  depositKnown: false,
  keyDepositKnown: false,
  rentFrom: null,
  waterReadingId: null,
  powerReadingId: null,
  waterBillingMode: null,
  powerBillingMode: null,
  managementStatus: 'STAGED',
  managedAt: null,
  ...overrides,
});

const lease = (
  importHandover: ImportHandover,
  overrides: Partial<Lease> = {},
) =>
  ({
    id: 'lease-1',
    roomId: 'room-1',
    status: LeaseStatus.ACTIVE,
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: null,
    rentAmount: 1800,
    rentCycle: RentCycle.MONTHLY,
    depositAmount: 1800,
    keyDepositAmount: 100,
    importHandover,
    ...overrides,
  }) as Lease;

const setup = (target: Lease) => {
  const leaseRepo = {
    findOne: jest.fn().mockResolvedValue(target),
    findOneOrFail: jest.fn().mockResolvedValue({
      room: { apartment: { status: ApartmentStatus.DELIVERED } },
    }),
    save: jest.fn((value) => Promise.resolve(value)),
  };
  const depositRepo = {
    existsBy: jest.fn().mockResolvedValue(false),
    save: jest.fn((value) => Promise.resolve({ id: 'deposit-1', ...value })),
  };
  const transactionRepo = {
    save: jest.fn((value) => Promise.resolve({ id: 'tx-1', ...value })),
  };
  const leaseFeeRepo = {
    save: jest.fn((value) => Promise.resolve({ id: 'fee-1', ...value })),
  };
  const billItemRepo = { find: jest.fn().mockResolvedValue([]) };
  const meterReadingRepo = { findOne: jest.fn().mockResolvedValue(null) };
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Lease
        ? leaseRepo
        : entity === Deposit
          ? depositRepo
          : entity === DepositTransaction
            ? transactionRepo
            : entity === LeaseFee
              ? leaseFeeRepo
              : entity === BillItem
                ? billItemRepo
                : entity === MeterReading
                  ? meterReadingRepo
                  : (() => {
                      throw new Error('unexpected repository');
                    })(),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: (run: (m: EntityManager) => unknown) => run(manager),
  } as unknown as DataSource;
  return {
    service: new ImportHandoverService(dataSource),
    leaseRepo,
    depositRepo,
    transactionRepo,
    leaseFeeRepo,
    billItemRepo,
    meterReadingRepo,
  };
};

const confirm = (target: Lease, input: Partial<ImportHandoverDto>) => {
  const context = setup(target);
  return {
    ...context,
    result: context.service.confirm(
      target.id,
      { confirmed: true, ...input },
      'op-1',
    ),
  };
};

describe('迁入期限核实', () => {
  it('非待核实期限不能重复修改', async () => {
    const { result } = confirm(lease(handover({ termType: '固定期限' })), {
      termType: '不定期',
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('合同期限已确认，不能重复修改'),
    );
  });
  it('固定期限必须提供结束日期', async () => {
    const { result } = confirm(lease(handover()), { termType: '固定期限' });
    await expect(result).rejects.toThrow(BadRequestException);
  });
  it('结束日期须晚于起租日期', async () => {
    for (const endDate of ['2026-01-01', '2025-12-31']) {
      const { result } = confirm(lease(handover()), {
        termType: '固定期限',
        endDate,
      });
      await expect(result).rejects.toThrow(BadRequestException);
    }
  });
  it('固定期限写入结束日期并标记期限类型', async () => {
    const target = lease(handover());
    const { result } = confirm(target, {
      termType: '固定期限',
      endDate: '2026-12-31',
    });
    await result;
    expect(target.endDate).toEqual(new Date('2026-12-31T00:00:00Z'));
    expect(target.importHandover!.termType).toBe('固定期限');
  });
  it('不定期清空结束日期', async () => {
    const target = lease(handover(), {
      endDate: new Date('2026-12-31T00:00:00Z'),
    });
    const { result } = confirm(target, { termType: '不定期' });
    await result;
    expect(target.endDate).toBeNull();
    expect(target.importHandover!.termType).toBe('不定期');
  });
});

describe('水电计费方式接续', () => {
  it('含租模式不要求虚构表计读数', async () => {
    const target = lease(handover({ termType: '固定期限' }));
    await confirm(target, { waterBillingMode: 'INCLUDED' }).result;
    expect(target.importHandover!.waterBillingMode).toBe('INCLUDED');
    expect(target.importHandover!.waterReadingId).toBeNull();
  });

  it('固定费转换为随租金账期计收的租约费用', async () => {
    const target = lease(handover({ termType: '固定期限' }));
    const { result, leaseFeeRepo } = confirm(target, {
      powerBillingMode: 'FIXED',
      powerFixedAmount: 80,
    });
    await result;
    expect(leaseFeeRepo.save).toHaveBeenCalledWith({
      leaseId: target.id,
      type: FeeType.OTHER,
      name: '电费（固定）',
      amount: 80,
    });
    expect(target.importHandover!.powerBillingMode).toBe('FIXED');
  });
});

describe('迁入押金期初核实', () => {
  it('已确认的押金不能重复入账', async () => {
    const { result } = confirm(lease(handover({ depositKnown: true })), {
      depositPaid: 1800,
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('押金已确认，不能重复入账'),
    );
  });
  it('已退与已抵扣合计不能超过已收', async () => {
    const { result } = confirm(lease(handover()), {
      depositPaid: 1000,
      depositRefunded: 800,
      depositDeducted: 300,
    });
    await expect(result).rejects.toThrow(BadRequestException);
  });
  it('补记押金余额与非现金流水，并标记已确认', async () => {
    const target = lease(handover());
    const { result, depositRepo, transactionRepo } = confirm(target, {
      keyDepositPaid: 100,
      keyDepositRefunded: 20,
    });
    await result;
    expect(depositRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        leaseId: 'lease-1',
        type: DepositType.KEY,
        amount: 100,
        paidAmount: 100,
        refundedAmount: 20,
        status: DepositStatus.PAID,
        note: '历史期初余额，截至 2026-09-01 前一日',
      }),
    );
    expect(transactionRepo.save).toHaveBeenCalledTimes(2);
    expect(transactionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        depositId: 'deposit-1',
        type: DepositTransactionType.CHARGE,
        amount: 100,
        method: null,
        operatorId: 'op-1',
      }),
    );
    expect(transactionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        type: DepositTransactionType.REFUND,
        amount: 20,
      }),
    );
    expect(target.importHandover!.keyDepositKnown).toBe(true);
  });
  it('已有押金记录时引导走押金管理', async () => {
    const target = lease(handover());
    const { result, depositRepo } = confirm(target, { depositPaid: 1800 });
    depositRepo.existsBy.mockResolvedValue(true);
    await expect(result).rejects.toThrow(
      new BadRequestException('该租约已有此押金记录，请通过押金管理办理'),
    );
  });
  it('未填已收金额则跳过押金', async () => {
    const target = lease(handover());
    const { result, depositRepo, transactionRepo } = confirm(target, {});
    await result;
    expect(depositRepo.existsBy).not.toHaveBeenCalled();
    expect(transactionRepo.save).not.toHaveBeenCalled();
    expect(target.importHandover!.depositKnown).toBe(false);
  });
});

describe('迁入居住情况核实', () => {
  it('数据截止日之后的退租日期仍可确认', async () => {
    const target = lease(handover({ occupancy: '待核实' }));
    await confirm(target, {
      occupancy: '已退租',
      terminatedDate: '2026-09-05',
    }).result;
    expect(target.terminatedAt).toEqual(new Date('2026-09-05T00:00:00Z'));
    expect(target.status).toBe(LeaseStatus.TERMINATED);
    expect(target.importHandover!.occupancy).toBe('已退租');
  });
  it('未来退租日期被拒绝', async () => {
    const { result } = confirm(lease(handover({ occupancy: '待核实' })), {
      occupancy: '已退租',
      terminatedDate: '2099-12-31',
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('退租日期不能是未来日期'),
    );
  });
  it('退租日期不能早于起租日期', async () => {
    const { result } = confirm(lease(handover({ occupancy: '待核实' })), {
      occupancy: '已退租',
      terminatedDate: '2025-12-31',
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('已退租需提供起租日之后的实际退租日期'),
    );
  });
});

describe('迁入租金接续确认', () => {
  const rentFrom = { rentFrom: '2026-08-01' };
  it('首个租金账期早于数据截止日仍可确认', async () => {
    const target = lease(handover({ termType: '固定期限' }));
    const { service } = setup(target);
    await service.confirm(target.id, { confirmed: true, ...rentFrom }, 'op-1');
    expect(target.importHandover!.rentFrom).toBe('2026-08-01');
  });
  it('旧账已覆盖的期间仍拒绝重复接续', async () => {
    const target = lease(handover({ termType: '固定期限' }));
    const { service, billItemRepo } = setup(target);
    billItemRepo.find.mockResolvedValue([
      {
        name: '房租',
        category: BillCategory.RENT,
        periodEnd: new Date('2026-08-31T00:00:00Z'),
      },
    ]);
    await expect(
      service.confirm(target.id, { confirmed: true, ...rentFrom }, 'op-1'),
    ).rejects.toThrow(
      new BadRequestException('租金或固定费已被旧账覆盖，不能重复接续该期间'),
    );
  });
});

describe('迁入水电起算读数', () => {
  const baseline = {
    id: 'reading-1',
    readingDate: new Date('2026-09-05T00:00:00Z'),
    leaseId: 'lease-1',
    meter: { roomId: 'room-1', type: MeterType.WATER },
  };
  const input = {
    confirmed: true,
    waterBillingMode: 'METERED' as const,
    waterReadingId: 'reading-1',
  };
  it('起算读数晚于数据截止日但期末一致仍可确认', async () => {
    const target = lease(handover({ termType: '固定期限' }));
    const { service, billItemRepo, meterReadingRepo } = setup(target);
    meterReadingRepo.findOne.mockResolvedValue(baseline);
    billItemRepo.find.mockResolvedValue([
      { periodEnd: new Date('2026-09-05T00:00:00Z') },
    ]);
    await service.confirm(target.id, input, 'op-1');
    expect(target.importHandover!.waterReadingId).toBe('reading-1');
    expect(target.importHandover!.waterBillingMode).toBe('METERED');
  });
  it('起算读数日期与最后一笔历史水电期末不一致被拒绝', async () => {
    const target = lease(handover({ termType: '固定期限' }));
    const { service, billItemRepo, meterReadingRepo } = setup(target);
    meterReadingRepo.findOne.mockResolvedValue(baseline);
    billItemRepo.find.mockResolvedValue([
      { periodEnd: new Date('2026-08-31T00:00:00Z') },
    ]);
    await expect(service.confirm(target.id, input, 'op-1')).rejects.toThrow(
      new BadRequestException(
        '所选读数日期应与最后一笔历史水电费用结束日一致，请核对已结算区间',
      ),
    );
  });
});
