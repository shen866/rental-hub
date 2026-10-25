import { DataSource } from 'typeorm';
import { Meter } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { MasterLease } from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseQueryService } from '../../master-leases';
import { Expense } from '../entities/expense.entity';
import { ExpenseEngineService } from './expense-engine.service';
import { MasterMeterService } from './master-meter.service';

/** 总表更正的独立并发边界：合同、表计、应付必须按固定顺序进入。 */
describe('MasterMeterService correction lock order', () => {
  it('按 MasterLease → Meter → Expense 执行并返回重算与追回结果', async () => {
    const lockOrder: string[] = [];
    const target = {
      id: 'reading',
      meterId: 'meter',
      masterLeaseId: 'ml1',
      leaseId: null,
      meter: { id: 'meter', apartmentId: 'a1' },
      month: new Date('2025-02-01T00:00:00Z'),
      value: 130,
      usageOffset: 0,
      transition: null,
    };
    const readingRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(target)
        .mockResolvedValueOnce(target)
        .mockResolvedValue(null),
      findOneOrFail: jest.fn().mockResolvedValue(target),
      create: jest.fn((value) => value),
      save: jest.fn((value) => Promise.resolve(value)),
    };
    const masterLeaseRepo = {
      findOne: jest.fn(() => {
        lockOrder.push('MasterLease');
        return Promise.resolve({ id: 'ml1' });
      }),
    };
    const meterRepo = {
      findOneOrFail: jest.fn(() => {
        lockOrder.push('Meter');
        return Promise.resolve({ id: 'meter', initialValue: 0 });
      }),
    };
    const repos = new Map<unknown, unknown>([
      [MeterReading, readingRepo],
      [MasterLease, masterLeaseRepo],
      [Meter, meterRepo],
      [Expense, {}],
    ]);
    const manager = { getRepository: (entity: unknown) => repos.get(entity) };
    const dataSource = {
      getRepository: (entity: unknown) => repos.get(entity),
      transaction: (callback: (manager: unknown) => unknown) =>
        callback(manager),
    };
    const expenseEngine = {
      recalculateMasterLeaseUtilityExpenses: jest.fn(() => {
        lockOrder.push('Expense');
        return Promise.resolve({
          recalculatedExpenseIds: ['expense'],
          recoveryRequiredExpenseIds: ['recovery'],
        });
      }),
    };
    const service = new MasterMeterService(
      dataSource as unknown as DataSource,
      {} as MasterLeaseQueryService,
      {} as MetersService,
      expenseEngine as unknown as ExpenseEngineService,
    );

    const result = await service.correct(
      'reading',
      { value: 120, reason: '录高' },
      'user',
    );

    expect(lockOrder).toEqual(['MasterLease', 'Meter', 'Expense']);
    expect(result).toMatchObject({
      reading: { value: 120, correctionNote: '录高', correctedById: 'user' },
      recalculatedExpenseIds: ['expense'],
      recoveryRequiredExpenseIds: ['recovery'],
    });
  });
});
