import {
  HistoryRowValidator,
  normalizeHistoryDate,
} from './history-row.validator';
import type { HistoryParseResult } from '../types/history-row.type';
const lease = {
  rowNumber: 2,
  apartmentName: '公寓',
  roomNo: '001',
  leaseRef: 'L1',
  startDate: '2026-01-01',
  termType: '待核实',
  occupancy: '在住',
};
const bill = {
  rowNumber: 2,
  apartmentName: '公寓',
  leaseRef: 'L1',
  billRef: 'B1',
  billingDate: '2026-08-01',
  periodStart: '2026-08-01',
  periodEnd: '2026-08-31',
  totalAmount: 1800,
};
const validate = (data: Partial<HistoryParseResult>, today = '2026-09-14') =>
  new HistoryRowValidator().validate(
    {
      leases: [],
      bills: [],
      readings: [],
      ...data,
    },
    today,
  );
describe('历史事实校验', () => {
  it('日期不溢出，不接受非法闰日', () => {
    expect(normalizeHistoryDate('2026-02-29')).toBeNull();
    expect(normalizeHistoryDate('2024年2月29日')).toBe('2024-02-29');
  });
  it('缺失租金和期限保留未知，不补 6 个月或单价', () => {
    const result = validate({ leases: [lease] });
    expect(result.errors).toEqual([]);
    expect(result.data.leases[0].endDate).toBeUndefined();
    expect(result.data.leases[0].waterUnitPrice).toBeUndefined();
    expect(result.data.leases[0].rentAmount).toBeUndefined();
  });
  it('已退租必须提供实际日期', () => {
    expect(
      validate({ leases: [{ ...lease, occupancy: '已退租' }] }).errors,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ column: '实际退租日期' }),
      ]),
    );
  });
  it('历史账单无读数、无已收仍可归档，0 与未知不同', () => {
    expect(validate({ bills: [bill] }).errors).toEqual([]);
    expect(
      validate({ bills: [bill] }).data.bills[0].paidAmount,
    ).toBeUndefined();
    expect(
      validate({ bills: [{ ...bill, paidAmount: 0 }] }).data.bills[0]
        .paidAmount,
    ).toBe(0);
  });
  it('原应收需等于明细且已收加减免不能超额', () => {
    const result = validate({
      bills: [
        {
          ...bill,
          rentAmount: 1700,
          paidAmount: 1790,
          reductionAmount: 20,
          note: '优惠',
        },
      ],
    });
    expect(result.errors).toHaveLength(2);
  });
  it('拒绝无效可选金额和超出数据库精度的数值', () => {
    for (const rentAmount of [NaN, Infinity, -1, 1.234, 1e10])
      expect(
        validate({ leases: [{ ...lease, rentAmount }] }).errors.length,
      ).toBeGreaterThan(0);
  });
  it('押金的已退与已抵扣不能超过已收', () => {
    expect(
      validate({
        leases: [
          {
            ...lease,
            depositAmount: 1000,
            depositPaid: 500,
            depositRefunded: 400,
            depositDeducted: 200,
          },
        ],
      }).errors.length,
    ).toBeGreaterThan(0);
  });
  it('单独读数允许缺月份与租约关系，但至少需要一种读数', () => {
    expect(
      validate({
        readings: [
          {
            rowNumber: 2,
            apartmentName: '公寓',
            roomNo: '001',
            readingDate: '2026-08-01',
            waterValue: 0,
          },
        ],
      }).errors,
    ).toEqual([]);
  });
  it('起租、退租、抄表日期在未来直接拒绝', () => {
    expect(
      validate({ leases: [{ ...lease, startDate: '2026-09-15' }] }).errors,
    ).toEqual([
      expect.objectContaining({
        column: '租约开始日期',
        message: '起租日期在未来；尚未起租的合同请走正常签约',
      }),
    ]);
    expect(
      validate({
        leases: [
          { ...lease, occupancy: '已退租', terminatedDate: '2026-09-15' },
        ],
      }).errors,
    ).toEqual([
      expect.objectContaining({
        column: '实际退租日期',
        message: '退租日期不能是未来日期',
      }),
    ]);
    expect(
      validate({
        readings: [
          {
            rowNumber: 2,
            apartmentName: '公寓',
            roomNo: '001',
            readingDate: '2026-09-15',
            waterValue: 1,
          },
        ],
      }).errors,
    ).toEqual([
      expect.objectContaining({
        column: '抄表日期',
        message: '抄表日期不能是未来日期',
      }),
    ]);
  });
  it('账单费用期间在未来只提示不阻断', () => {
    const result = validate({
      bills: [
        {
          ...bill,
          billingDate: '2026-09-01',
          periodStart: '2026-09-01',
          periodEnd: '2026-09-30',
        },
      ],
    });
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([
      expect.objectContaining({
        row: '历史账单 第2行',
        message: '该账单费用期间在未来，请核对是否填错年份',
      }),
    ]);
  });
});
