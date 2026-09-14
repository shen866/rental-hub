import { BadRequestException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { Bill } from '../bills/entities/bill.entity';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import type { ImportHandover } from '../leases/entities/import-handover';
import { ImportRevision } from './entities/import-revision.entity';
import type { ImportCorrectionDto } from './dto/import-correction.dto';
import { ImportCorrectionsService } from './import-corrections.service';

const handover = (overrides: Partial<ImportHandover> = {}): ImportHandover => ({
  sourceName: '台账',
  leaseRef: 'L1',
  batchId: 'b1',
  cutoffDate: '2026-09-01',
  termType: '固定期限',
  occupancy: '待核实',
  rentKnown: true,
  cycleKnown: true,
  waterPriceKnown: true,
  powerPriceKnown: true,
  depositKnown: true,
  keyDepositKnown: true,
  rentFrom: null,
  waterReadingId: null,
  powerReadingId: null,
  waterBillingMode: null,
  powerBillingMode: null,
  managementStatus: 'STAGED',
  managedAt: null,
  ...overrides,
});

const lease = (overrides: Partial<Lease> = {}) =>
  ({
    id: 'lease-1',
    roomId: 'room-1',
    status: LeaseStatus.DRAFT,
    startDate: new Date('2026-01-01T00:00:00Z'),
    endDate: new Date('2026-12-31T00:00:00Z'),
    terminatedAt: null,
    rentAmount: 1800,
    importHandover: handover(),
    ...overrides,
  }) as Lease;

const setup = (target: Lease) => {
  const leaseRepo = {
    findOne: jest.fn().mockResolvedValue(target),
    save: jest.fn((value) => Promise.resolve(value)),
  };
  const billRepo = { find: jest.fn().mockResolvedValue([]) };
  const revisionRepo = { save: jest.fn((value) => Promise.resolve(value)) };
  const manager = {
    query: jest.fn(),
    getRepository: (entity: unknown) =>
      entity === Lease
        ? leaseRepo
        : entity === Bill
          ? billRepo
          : entity === ImportRevision
            ? revisionRepo
            : (() => {
                throw new Error('unexpected repository');
              })(),
  } as unknown as EntityManager;
  const dataSource = {
    transaction: (run: (m: EntityManager) => unknown) => run(manager),
  } as unknown as DataSource;
  return {
    service: new ImportCorrectionsService(dataSource),
    leaseRepo,
    revisionRepo,
  };
};

const correct = (target: Lease, input: Partial<ImportCorrectionDto>) => {
  const context = setup(target);
  return {
    ...context,
    result: context.service.correct(
      target.id,
      { version: 0, reason: '资料录错', ...input },
      'op-1',
    ),
  };
};

describe('导入资料纠错的退租事实', () => {
  it('改为已退租必须提供实际退租日期', async () => {
    const { result } = correct(lease(), { occupancy: '已退租' });
    await expect(result).rejects.toThrow(
      new BadRequestException('已退租需提供起租日之后的实际退租日期'),
    );
  });
  it('数据截止日之后的退租日期可以纠正并保留版本留痕', async () => {
    const target = lease();
    const { result, revisionRepo } = correct(target, {
      occupancy: '已退租',
      terminatedDate: '2026-09-10',
    });
    await result;
    expect(target.terminatedAt).toEqual(new Date('2026-09-10T00:00:00Z'));
    expect(target.status).toBe(LeaseStatus.TERMINATED);
    expect(target.importHandover!.occupancy).toBe('已退租');
    expect(target.importHandover!.rentFrom).toBeNull();
    expect(revisionRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ leaseId: 'lease-1', action: 'CORRECT' }),
    );
  });
  it('未来退租日期被拒绝', async () => {
    const { result } = correct(lease(), {
      occupancy: '已退租',
      terminatedDate: '2099-12-31',
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('退租日期不能是未来日期'),
    );
  });
  it('退租日期早于起租日期被拒绝', async () => {
    const { result } = correct(lease(), {
      occupancy: '已退租',
      terminatedDate: '2025-12-31',
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('退租日期不能早于起租日期'),
    );
  });
  it('已退租租约可以单独修正退租日期', async () => {
    const target = lease({
      status: LeaseStatus.TERMINATED,
      terminatedAt: new Date('2026-09-05T00:00:00Z'),
      importHandover: handover({ occupancy: '已退租' }),
    });
    await correct(target, { terminatedDate: '2026-09-06' }).result;
    expect(target.terminatedAt).toEqual(new Date('2026-09-06T00:00:00Z'));
    expect(target.importHandover!.occupancy).toBe('已退租');
  });
  it('改回在住时清除退租事实', async () => {
    const target = lease({
      status: LeaseStatus.TERMINATED,
      terminatedAt: new Date('2026-09-05T00:00:00Z'),
      importHandover: handover({ occupancy: '已退租' }),
    });
    await correct(target, { occupancy: '在住' }).result;
    expect(target.terminatedAt).toBeNull();
    expect(target.status).toBe(LeaseStatus.DRAFT);
    expect(target.importHandover!.occupancy).toBe('在住');
  });
  it('在住或待核实租约不能填写退租日期', async () => {
    const { result } = correct(lease({ importHandover: handover() }), {
      terminatedDate: '2026-09-05',
    });
    await expect(result).rejects.toThrow(
      new BadRequestException('仅已退租租约可以填写退租日期'),
    );
  });
});

describe('导入资料纠错的起租日期', () => {
  it('起租日期改为过去日期可以纠正', async () => {
    const target = lease();
    await correct(target, { startDate: '2025-06-01' }).result;
    expect(target.startDate).toEqual(new Date('2025-06-01T00:00:00Z'));
  });
  it('起租日期改为未来日期被拒绝', async () => {
    const { result } = correct(lease(), { startDate: '2099-01-01' });
    await expect(result).rejects.toThrow(
      new BadRequestException('起租日期在未来；尚未起租的合同请走正常签约'),
    );
  });
  it('已退租租约的起租日期不能改到晚于退租日期', async () => {
    const target = lease({
      status: LeaseStatus.TERMINATED,
      terminatedAt: new Date('2026-09-05T00:00:00Z'),
      importHandover: handover({ occupancy: '已退租' }),
    });
    const { result } = correct(target, { startDate: '2026-09-06' });
    await expect(result).rejects.toThrow(
      new BadRequestException('起租日期不能晚于退租日期'),
    );
  });
});
