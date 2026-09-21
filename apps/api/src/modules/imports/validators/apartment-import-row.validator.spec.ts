import { ApartmentImportRowValidator } from './apartment-import-row.validator';
import type { ApartmentImportRow } from '../types/apartment-row.type';

const TODAY = '2026-09-17';

const row = (values: Partial<ApartmentImportRow> = {}): ApartmentImportRow => ({
  rowNumber: 2,
  apartmentCode: 'GY001',
  apartmentName: '阳光公寓',
  address: '阳光路 1 号',
  landlordName: '李四',
  startDate: '2024-03-01',
  endDate: '2027-02-28',
  rentAmount: 5000,
  ...values,
});

describe('ApartmentImportRowValidator', () => {
  const validator = new ApartmentImportRowValidator();

  it('完整行通过校验（含抄表结算与基线读数）', () => {
    expect(
      validator.validate(
        [
          row({
            landlordPhone: '19900000000',
            rentCycle: '季付',
            rentStartDate: '2024-06-01',
            depositAmount: 5000,
            utilityBillingMode: '抄表结算',
            waterUnitPrice: 4,
            powerUnitPrice: 0.8,
            waterBaseline: 128,
            powerBaseline: 3000,
            note: '老合同接管',
          }),
        ],
        TODAY,
      ),
    ).toEqual([]);
  });

  it('缺省结算方式为房东直缴，无需单价与读数', () => {
    expect(validator.validate([row()], TODAY)).toEqual([]);
  });

  it('必填列缺失时定位到对应字段（含公寓编号）', () => {
    const errors = validator.validate(
      [
        row({
          apartmentCode: undefined,
          apartmentName: undefined,
          landlordName: undefined,
          startDate: undefined,
          endDate: undefined,
          rentAmount: undefined,
        }),
      ],
      TODAY,
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'apartmentCode' }),
        expect.objectContaining({ field: 'apartmentName' }),
        expect.objectContaining({ field: 'landlordName' }),
        expect.objectContaining({ field: 'startDate' }),
        expect.objectContaining({ field: 'endDate' }),
        expect.objectContaining({ field: 'rentAmount' }),
      ]),
    );
  });

  it('编号超长时报错', () => {
    const errors = validator.validate(
      [row({ apartmentCode: 'X'.repeat(51) })],
      TODAY,
    );
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'apartmentCode',
        message: expect.stringContaining('过长'),
      }),
    ]);
  });

  it('开始日期晚于今天报错，结束日期须晚于今天且晚于开始日期', () => {
    const futureStart = validator.validate(
      [row({ startDate: '2026-09-18' })],
      TODAY,
    );
    expect(futureStart).toEqual([
      expect.objectContaining({
        field: 'startDate',
        message: expect.stringContaining('不能晚于今天'),
      }),
    ]);
    const pastEnd = validator.validate([row({ endDate: '2026-09-17' })], TODAY);
    expect(pastEnd).toEqual([
      expect.objectContaining({
        field: 'endDate',
        message: expect.stringContaining('必须晚于今天'),
      }),
    ]);
    const reversed = validator.validate(
      [row({ startDate: '2024-03-01', endDate: '2024-03-01' })],
      '2024-02-01',
    );
    // 结束日期不晚于开始日期时必与「开始日期晚于今天」同时出现，只关心顺序错误在其中
    expect(reversed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'endDate',
          message: expect.stringContaining('结束日期必须晚于开始日期'),
        }),
      ]),
    );
  });

  it('日期格式无效与负数金额分别报错', () => {
    const errors = validator.validate(
      [row({ startDate: '2024-13-40', depositAmount: -1 })],
      TODAY,
    );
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

  it('付款周期与结算方式只接受可识别取值（中文标签或枚举值）', () => {
    const errors = validator.validate(
      [row({ rentCycle: '半年付', utilityBillingMode: '包水电' })],
      TODAY,
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'rentCycle' }),
        expect.objectContaining({ field: 'utilityBillingMode' }),
      ]),
    );
    expect(
      validator.validate(
        [row({ rentCycle: 'MONTHLY', utilityBillingMode: 'LANDLORD_BILL' })],
        TODAY,
      ),
    ).toEqual([]);
  });

  it('抄表结算必须填写总表水电单价与总表读数', () => {
    const errors = validator.validate(
      [row({ utilityBillingMode: '抄表结算' })],
      TODAY,
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'waterUnitPrice',
          message: expect.stringContaining('水费单价'),
        }),
        expect.objectContaining({ field: 'powerUnitPrice' }),
        expect.objectContaining({
          field: 'waterBaseline',
          message: expect.stringContaining('缺初始读数'),
        }),
        expect.objectContaining({ field: 'powerBaseline' }),
      ]),
    );
    expect(
      validator.validate(
        [
          row({
            utilityBillingMode: '抄表结算',
            waterUnitPrice: 4,
            powerUnitPrice: 0.8,
          }),
        ],
        TODAY,
      ),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'waterBaseline' }),
        expect.objectContaining({ field: 'powerBaseline' }),
      ]),
    );
  });

  it('房东直缴不接受总表读数', () => {
    const errors = validator.validate(
      [row({ utilityBillingMode: '房东直缴', waterBaseline: 128 })],
      TODAY,
    );
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'waterBaseline',
        message: expect.stringContaining('房东直缴'),
      }),
    ]);
  });

  it('批内公寓编号去重（不区分大小写）', () => {
    const errors = validator.validate(
      [
        row(),
        row({
          rowNumber: 3,
          apartmentCode: 'gy001',
          apartmentName: '月光公寓',
        }),
        row({
          rowNumber: 4,
          apartmentCode: 'GY002',
          apartmentName: '星光公寓',
        }),
      ],
      TODAY,
    );
    expect(errors).toEqual([
      expect.objectContaining({
        rowNumber: 3,
        field: 'apartmentCode',
        message: expect.stringContaining('第 2 行重复'),
      }),
    ]);
  });

  it('批内公寓名称去重（不区分大小写）', () => {
    const errors = validator.validate(
      [
        row(),
        row({
          rowNumber: 3,
          apartmentCode: 'GY002',
          apartmentName: '阳光公寓',
        }),
      ],
      TODAY,
    );
    expect(errors).toEqual([
      expect.objectContaining({
        rowNumber: 3,
        field: 'apartmentName',
        message: expect.stringContaining('第 2 行重复'),
      }),
    ]);
  });
});
