import { Test } from '@nestjs/testing';
import { HistoryRow } from '../types/history-row.type';
import { HistoryRowValidator } from './history-row.validator';

describe('HistoryRowValidator', () => {
  let validator: HistoryRowValidator;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [HistoryRowValidator],
    }).compile();
    validator = module.get(HistoryRowValidator);
  });

  function buildRow(overrides: Partial<HistoryRow> = {}): HistoryRow {
    return {
      rowNumber: 2,
      apartmentName: '阳光花园',
      roomNo: '101',
      tenantName: '张三',
      tenantPhone: '13800138000',
      billingMonth: '2024-03',
      leaseStartDate: '2024-03-01',
      rentAmount: 1500,
      otherFees: [],
      ...overrides,
    };
  }

  it('有效行应生成命令', () => {
    const { commands, errors } = validator.validate([buildRow()]);
    expect(errors).toHaveLength(0);
    expect(commands).toHaveLength(1);
    expect(commands[0].rentAmount).toBe(1500);
  });

  it('缺少必填项应报错', () => {
    const { commands, errors } = validator.validate([
      buildRow({ apartmentName: '', tenantPhone: '' }),
    ]);
    expect(commands).toHaveLength(0);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('手机号格式错误应报错', () => {
    const { errors } = validator.validate([
      buildRow({ tenantPhone: '123456789' }),
    ]);
    expect(errors.some((e) => e.column === '租客手机号')).toBe(true);
  });

  it('账单年月格式错误应报错', () => {
    const { errors } = validator.validate([
      buildRow({ billingMonth: '2024/03' }),
    ]);
    expect(errors.some((e) => e.column === '账单年月')).toBe(true);
  });

  it('水电读数倒退应报错', () => {
    const { errors } = validator.validate([
      buildRow({
        waterPreviousReading: 100,
        waterCurrentReading: 90,
      }),
    ]);
    expect(errors.some((e) => e.column === '水费_本期读数')).toBe(true);
  });

  it('水电金额与读数不一致应报错', () => {
    const { errors } = validator.validate([
      buildRow({
        waterPreviousReading: 100,
        waterCurrentReading: 110,
        waterUnitPrice: 5,
        waterAmount: 40,
      }),
    ]);
    expect(errors.some((e) => e.column === '水费_金额')).toBe(true);
  });

  it('实收金额小于 0 应报错', () => {
    const { errors } = validator.validate([buildRow({ paidAmount: -100 })]);
    expect(errors.some((e) => e.column === '实收金额')).toBe(true);
  });
});
