import { Test } from '@nestjs/testing';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { HistoryLeaseRow, HistoryReadingRow } from '../types/history-row.type';
import { HistoryRowValidator } from './history-row.validator';

dayjs.extend(utc);

describe('HistoryRowValidator', () => {
  let validator: HistoryRowValidator;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [HistoryRowValidator],
    }).compile();
    validator = module.get(HistoryRowValidator);
  });

  function buildLeaseRow(
    overrides: Partial<HistoryLeaseRow> = {},
  ): HistoryLeaseRow {
    return {
      rowNumber: 2,
      apartmentName: '阳光花园',
      roomNo: '101',
      tenantName: '张三',
      tenantPhone: '13800138000',
      startDate: '2024-01-01',
      endDate: '2024-06-30',
      rentAmount: 1500,
      ...overrides,
    };
  }

  function buildReadingRow(
    overrides: Partial<HistoryReadingRow> = {},
  ): HistoryReadingRow {
    return {
      rowNumber: 2,
      apartmentName: '阳光花园',
      roomNo: '101',
      readingDate: '2024-01-15',
      waterValue: 100,
      powerValue: 500,
      ...overrides,
    };
  }

  const validate = (
    leases: HistoryLeaseRow[],
    readings: HistoryReadingRow[] = [],
  ) => validator.validate({ leases, readings });

  it('有效行应生成命令并填充默认值', () => {
    const { data, errors } = validate([buildLeaseRow()]);
    expect(errors).toHaveLength(0);
    expect(data.leases).toHaveLength(1);
    const lease = data.leases[0];
    expect(lease.rentAmount).toBe(1500);
    expect(lease.managementFee).toBe(0);
    expect(lease.waterUnitPrice).toBe(1);
    expect(dayjs.utc(lease.endDate).format('YYYY-MM-DD')).toBe('2024-06-30');
  });

  it('结束日期缺省时应默认为开始日期 + 6 个月', () => {
    const { data, errors } = validate([buildLeaseRow({ endDate: undefined })]);
    expect(errors).toHaveLength(0);
    expect(dayjs.utc(data.leases[0].endDate).format('YYYY-MM-DD')).toBe(
      '2024-07-01',
    );
  });

  it('缺少必填项应报错', () => {
    const { data, errors } = validate([
      buildLeaseRow({ apartmentName: '', roomNo: '' }),
    ]);
    expect(data.leases).toHaveLength(0);
    expect(errors.some((e) => e.column === '公寓名称')).toBe(true);
    expect(errors.some((e) => e.column === '房间号')).toBe(true);
  });

  it('租客姓名与手机号留空时应生成命令且不报错', () => {
    const { data, errors } = validate([
      buildLeaseRow({ tenantName: '', tenantPhone: '' }),
    ]);
    expect(errors).toHaveLength(0);
    expect(data.leases).toHaveLength(1);
    expect(data.leases[0].tenantName).toBeUndefined();
    expect(data.leases[0].tenantPhone).toBeUndefined();
  });

  it('租客姓名与手机号仅填一项应报错', () => {
    const onlyName = validate([buildLeaseRow({ tenantPhone: '' })]);
    expect(onlyName.errors.some((e) => e.column === '租客信息')).toBe(true);

    const onlyPhone = validate([buildLeaseRow({ tenantName: '' })]);
    expect(onlyPhone.errors.some((e) => e.column === '租客信息')).toBe(true);
  });

  it('手机号格式错误应报错', () => {
    const { errors } = validate([buildLeaseRow({ tenantPhone: '123456789' })]);
    expect(errors.some((e) => e.column === '租客手机号')).toBe(true);
  });

  it('日期格式错误应报错', () => {
    const { errors } = validate([buildLeaseRow({ startDate: '2024-13-01' })]);
    expect(errors.some((e) => e.column === '租约开始日期')).toBe(true);
  });

  it('应支持 YYYY/MM/DD 日期格式', () => {
    const { data, errors } = validate([
      buildLeaseRow({ startDate: '2024/01/01' }),
    ]);
    expect(errors).toHaveLength(0);
    expect(dayjs.utc(data.leases[0].startDate).format('YYYY-MM-DD')).toBe(
      '2024-01-01',
    );
  });

  it('应支持 YYYY年M月D日 日期格式', () => {
    const { data, errors } = validate([
      buildLeaseRow({ startDate: '2024年1月1日', endDate: '2024年6月30日' }),
    ]);
    expect(errors).toHaveLength(0);
    expect(dayjs.utc(data.leases[0].startDate).format('YYYY-MM-DD')).toBe(
      '2024-01-01',
    );
    expect(dayjs.utc(data.leases[0].endDate).format('YYYY-MM-DD')).toBe(
      '2024-06-30',
    );
  });

  it('结束日期不晚于开始日期应报错', () => {
    const { errors } = validate([buildLeaseRow({ endDate: '2024-01-01' })]);
    expect(errors.some((e) => e.column === '租约结束日期')).toBe(true);
  });

  it('费用为负应报错', () => {
    const { errors } = validate([
      buildLeaseRow({
        rentAmount: -1,
        depositAmount: -100,
        keyDepositAmount: -1,
      }),
    ]);
    expect(errors.some((e) => e.column === '租金')).toBe(true);
    expect(errors.some((e) => e.column === '押金')).toBe(true);
    expect(errors.some((e) => e.column === '钥匙押金')).toBe(true);
  });

  it('水电单价必须大于 0', () => {
    const { errors } = validate([
      buildLeaseRow({ waterUnitPrice: 0, powerUnitPrice: -1 }),
    ]);
    expect(errors.some((e) => e.column === '水费单价')).toBe(true);
    expect(errors.some((e) => e.column === '电费单价')).toBe(true);
  });

  it('抄表行水/电读数至少填一项', () => {
    const { errors } = validate(
      [buildLeaseRow()],
      [buildReadingRow({ waterValue: undefined, powerValue: undefined })],
    );
    expect(errors.some((e) => e.column === '水表读数')).toBe(true);
  });

  it('抄表读数为负应报错', () => {
    const { errors } = validate(
      [buildLeaseRow()],
      [buildReadingRow({ powerValue: -5 })],
    );
    expect(errors.some((e) => e.column === '电表读数')).toBe(true);
  });

  it('同一手机号姓名不一致应报错', () => {
    const { errors } = validate([
      buildLeaseRow(),
      buildLeaseRow({ rowNumber: 3, roomNo: '102', tenantName: '李四' }),
    ]);
    expect(errors.some((e) => e.column === '租客姓名')).toBe(true);
  });

  it('同房间重叠租约应裁剪前段结束日期', () => {
    const { data, errors } = validate([
      buildLeaseRow({ startDate: '2024-01-01', endDate: '2024-12-31' }),
      buildLeaseRow({
        rowNumber: 3,
        tenantPhone: '13900139000',
        startDate: '2024-06-01',
        endDate: '2024-12-31',
      }),
    ]);
    expect(errors).toHaveLength(0);
    const first = data.leases.find((l) => l.rowNumber === 2)!;
    expect(dayjs.utc(first.endDate).format('YYYY-MM-DD')).toBe('2024-05-31');
  });

  it('被后段完全覆盖的租约裁剪后应报错并剔除', () => {
    const { data, errors } = validate([
      buildLeaseRow({ startDate: '2024-03-01', endDate: '2024-04-30' }),
      buildLeaseRow({
        rowNumber: 3,
        tenantPhone: '13900139000',
        startDate: '2024-03-01',
        endDate: '2024-12-31',
      }),
    ]);
    expect(errors.some((e) => e.column === '租约结束日期')).toBe(true);
    expect(data.leases.find((l) => l.rowNumber === 2)).toBeUndefined();
  });

  it('同房间同类型读数按日期必须非递减', () => {
    const { errors } = validate(
      [buildLeaseRow()],
      [
        buildReadingRow({ readingDate: '2024-01-15', waterValue: 100 }),
        buildReadingRow({
          rowNumber: 3,
          readingDate: '2024-02-15',
          waterValue: 90,
        }),
      ],
    );
    expect(errors.some((e) => e.column === '水表读数')).toBe(true);
  });

  it('水/电读数分别校验非递减（电表倒退而水表正常）', () => {
    const { errors } = validate(
      [buildLeaseRow()],
      [
        buildReadingRow({
          readingDate: '2024-01-15',
          waterValue: 100,
          powerValue: 500,
        }),
        buildReadingRow({
          rowNumber: 3,
          readingDate: '2024-02-15',
          waterValue: 110,
          powerValue: 490,
        }),
      ],
    );
    expect(errors).toHaveLength(1);
    expect(errors[0].column).toBe('电表读数');
  });

  it('抄表行房间未在租约台账中出现应报错', () => {
    const { errors } = validate(
      [buildLeaseRow()],
      [buildReadingRow({ roomNo: '999' })],
    );
    expect(errors.some((e) => e.column === '房间号')).toBe(true);
  });

  it('抄表日期在租约期间内或前后 31 天内可通过', () => {
    const { errors } = validate(
      [buildLeaseRow({ startDate: '2024-02-01', endDate: '2024-07-31' })],
      [
        buildReadingRow({ readingDate: '2024-01-10' }), // 开始前 22 天
        buildReadingRow({ rowNumber: 3, readingDate: '2024-08-20' }), // 结束后 20 天
      ],
    );
    expect(errors).toHaveLength(0);
  });

  it('抄表日期超出邻近期应报错', () => {
    const { errors } = validate(
      [buildLeaseRow({ startDate: '2024-02-01', endDate: '2024-07-31' })],
      [buildReadingRow({ readingDate: '2023-12-01' })], // 开始前 62 天
    );
    expect(errors.some((e) => e.column === '抄表日期')).toBe(true);
  });

  it('错误行号应带 Sheet 名前缀', () => {
    const { errors } = validate(
      [buildLeaseRow({ tenantPhone: '' })],
      [buildReadingRow({ readingDate: '' })],
    );
    expect(errors.some((e) => e.row.startsWith('租约台账'))).toBe(true);
    expect(errors.some((e) => e.row.startsWith('抄表记录'))).toBe(true);
  });
});
