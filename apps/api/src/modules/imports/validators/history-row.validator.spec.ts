import { HistoryRowValidator } from './history-row.validator';
import type { ImportBatchRow } from '../types/history-row.type';

const row = (values: Partial<ImportBatchRow> = {}): ImportBatchRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  roomNo: '0101',
  startDate: '2026-01-01',
  rentAmount: 1800,
  waterUnitPrice: 4.5,
  waterBaseline: 128,
  powerUnitPrice: 1.2,
  powerBaseline: 3000,
  ...values,
});

describe('HistoryRowValidator', () => {
  const validator = new HistoryRowValidator();

  it('完整行通过校验', () => {
    expect(
      validator.validate([
        row({
          leaseRef: 'ZL0001',
          tenantName: '张三',
          tenantPhone: '13800000000',
          endDate: '2026-12-31',
          managementFee: 50,
          depositAmount: 3600,
        }),
      ]),
    ).toEqual([]);
  });

  it('必填列缺失时定位到对应字段', () => {
    const errors = validator.validate([
      row({ apartmentCode: undefined, rentAmount: undefined }),
    ]);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'apartmentCode' }),
        expect.objectContaining({ field: 'rentAmount' }),
      ]),
    );
  });

  it('开始日期晚于今天报错，结束日期不晚于开始日期报错', () => {
    const errors = validator.validate([
      row({ startDate: '2999-01-01', endDate: '2025-01-01' }),
    ]);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'startDate' }),
        expect.objectContaining({ field: 'endDate' }),
      ]),
    );
  });

  it('日期格式无效与负数金额分别报错', () => {
    const errors = validator.validate([
      row({ startDate: '2026-13-40', depositAmount: -1 }),
    ]);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'startDate' }),
        expect.objectContaining({
          field: 'depositAmount',
          message: expect.stringContaining('负数'),
        }),
      ]),
    );
  });

  it('水电单价与上期读数必填，缺失时逐字段报错', () => {
    expect(
      validator.validate([
        row({
          waterUnitPrice: undefined,
          waterBaseline: undefined,
          powerUnitPrice: undefined,
          powerBaseline: undefined,
        }),
      ]),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'waterUnitPrice',
          message: expect.stringContaining('水费单价'),
        }),
        expect.objectContaining({
          field: 'waterBaseline',
          message: expect.stringContaining('缺初始读数'),
        }),
        expect.objectContaining({ field: 'powerUnitPrice' }),
        expect.objectContaining({ field: 'powerBaseline' }),
      ]),
    );
    // 只填水电不填电也逐字段报错，不因「成对」放过缺失
    const errors = validator.validate([
      row({ powerUnitPrice: undefined, powerBaseline: undefined }),
    ]);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'powerUnitPrice' }),
        expect.objectContaining({ field: 'powerBaseline' }),
      ]),
    );
    expect(errors).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'waterUnitPrice' }),
        expect.objectContaining({ field: 'waterBaseline' }),
      ]),
    );
  });

  it('批内重复编号与重复房间分别报错', () => {
    const errors = validator.validate([
      row({ leaseRef: 'ZL0001' }),
      row({ leaseRef: 'ZL0001', roomNo: '0102' }),
      row(),
    ]);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'leaseRef' }),
        expect.objectContaining({ field: 'roomNo' }),
      ]),
    );
  });

  it('批内同一「编号 + 房间号」重复报错（不区分编号大小写）', () => {
    const errors = validator.validate([
      row({ apartmentCode: 'GY001', roomNo: '0101' }),
      row({ rowNumber: 3, apartmentCode: 'gy001', roomNo: '0101' }),
      row({ rowNumber: 4, apartmentCode: 'gy001', roomNo: '0102' }),
    ]);
    expect(errors).toEqual([
      expect.objectContaining({
        rowNumber: 3,
        field: 'roomNo',
        message: expect.stringContaining('第 2 行重复'),
      }),
    ]);
  });

  it('手机号格式错误报错', () => {
    expect(validator.validate([row({ tenantPhone: 'not-a-phone' })])).toEqual([
      expect.objectContaining({ field: 'tenantPhone' }),
    ]);
  });
});
