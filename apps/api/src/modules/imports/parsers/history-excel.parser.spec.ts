import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as XLSX from 'xlsx';
import { HistoryExcelParser } from './history-excel.parser';

const LEASE_HEADERS = [
  '公寓名称',
  '房间号',
  '租客姓名',
  '租客手机号',
  '租约开始日期',
  '租约结束日期',
  '租金',
  '管理费',
  '网费',
  '卫生费',
  '押金',
  '钥匙押金',
  '水费单价',
  '电费单价',
  '备注',
];

const READING_HEADERS = [
  '公寓名称',
  '房间号',
  '抄表日期',
  '水表读数',
  '电表读数',
  '备注',
];

const LEASE_ROW = [
  '阳光花园',
  '101',
  '张三',
  '13800138000',
  '2024-01-01',
  '2024-06-30',
  1500,
  50,
  30,
  20,
  1500,
  100,
  5,
  1.5,
  '示例租约',
];

const READING_ROW = ['阳光花园', '101', '2024-01-31', 110, 560, '1 月底抄表'];

describe('HistoryExcelParser', () => {
  let parser: HistoryExcelParser;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [HistoryExcelParser],
    }).compile();
    parser = module.get(HistoryExcelParser);
  });

  function buildBuffer(sheets: Record<string, unknown[][]>): Buffer {
    const workbook = XLSX.utils.book_new();
    for (const [name, rows] of Object.entries(sheets)) {
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet(rows),
        name,
      );
    }
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  function buildValidBuffer(): Buffer {
    return buildBuffer({
      租约台账: [LEASE_HEADERS, LEASE_ROW],
      抄表记录: [READING_HEADERS, READING_ROW],
    });
  }

  it('应解析双 Sheet 并完成列映射', () => {
    const { leases, readings } = parser.parse(buildValidBuffer());

    expect(leases).toHaveLength(1);
    expect(leases[0]).toMatchObject({
      rowNumber: 2,
      apartmentName: '阳光花园',
      roomNo: '101',
      tenantName: '张三',
      tenantPhone: '13800138000',
      startDate: '2024-01-01',
      endDate: '2024-06-30',
      rentAmount: 1500,
      managementFee: 50,
      networkFee: 30,
      sanitationFee: 20,
      depositAmount: 1500,
      keyDepositAmount: 100,
      waterUnitPrice: 5,
      powerUnitPrice: 1.5,
      note: '示例租约',
    });

    expect(readings).toHaveLength(1);
    expect(readings[0]).toMatchObject({
      rowNumber: 2,
      apartmentName: '阳光花园',
      roomNo: '101',
      readingDate: '2024-01-31',
      waterValue: 110,
      powerValue: 560,
      note: '1 月底抄表',
    });
  });

  it('缺少「抄表记录」Sheet 应报错', () => {
    const buffer = buildBuffer({ 租约台账: [LEASE_HEADERS, LEASE_ROW] });
    expect(() => parser.parse(buffer)).toThrow(BadRequestException);
    expect(() => parser.parse(buffer)).toThrow('抄表记录');
  });

  it('缺少「租约台账」Sheet 应报错', () => {
    const buffer = buildBuffer({ 抄表记录: [READING_HEADERS, READING_ROW] });
    expect(() => parser.parse(buffer)).toThrow(BadRequestException);
    expect(() => parser.parse(buffer)).toThrow('租约台账');
  });

  it('应跳过空行', () => {
    const buffer = buildBuffer({
      租约台账: [
        LEASE_HEADERS,
        LEASE_ROW,
        ['', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
        [...LEASE_ROW.slice(0, 1), '202', ...LEASE_ROW.slice(2)],
      ],
      抄表记录: [READING_HEADERS, [], READING_ROW],
    });

    const { leases, readings } = parser.parse(buffer);
    expect(leases).toHaveLength(2);
    expect(leases[1].roomNo).toBe('202');
    expect(readings).toHaveLength(1);
  });

  it('租约台账缺少必填列应报错', () => {
    const headers = LEASE_HEADERS.filter((h) => h !== '租金');
    const buffer = buildBuffer({
      租约台账: [
        headers,
        LEASE_ROW.filter((_, i) => LEASE_HEADERS[i] !== '租金'),
      ],
      抄表记录: [READING_HEADERS, READING_ROW],
    });
    expect(() => parser.parse(buffer)).toThrow('租金');
  });

  it('租约台账没有有效数据行应报错', () => {
    const buffer = buildBuffer({
      租约台账: [LEASE_HEADERS],
      抄表记录: [READING_HEADERS, READING_ROW],
    });
    expect(() => parser.parse(buffer)).toThrow(BadRequestException);
  });

  it('抄表记录可以为空', () => {
    const buffer = buildBuffer({
      租约台账: [LEASE_HEADERS, LEASE_ROW],
      抄表记录: [READING_HEADERS],
    });
    const { leases, readings } = parser.parse(buffer);
    expect(leases).toHaveLength(1);
    expect(readings).toHaveLength(0);
  });

  it('非法 Excel 文件时应抛出异常', () => {
    expect(() => parser.parse(Buffer.from('not excel'))).toThrow(
      BadRequestException,
    );
  });

  it('应把 Excel 日期单元格解析为 YYYY-MM-DD 字符串', () => {
    const workbook = XLSX.utils.book_new();
    const leaseSheet = XLSX.utils.aoa_to_sheet([
      LEASE_HEADERS,
      [
        '阳光花园',
        '101',
        '张三',
        '13800138000',
        new Date(Date.UTC(2024, 0, 1)),
        new Date(Date.UTC(2024, 5, 30)),
        1500,
        50,
        30,
        20,
        1500,
        100,
        5,
        1.5,
        '示例租约',
      ],
    ]);
    const readingSheet = XLSX.utils.aoa_to_sheet([
      READING_HEADERS,
      [
        '阳光花园',
        '101',
        new Date(Date.UTC(2024, 0, 31)),
        110,
        560,
        '1 月底抄表',
      ],
    ]);
    XLSX.utils.book_append_sheet(workbook, leaseSheet, '租约台账');
    XLSX.utils.book_append_sheet(workbook, readingSheet, '抄表记录');
    const buffer = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
    });

    const { leases, readings } = parser.parse(buffer);

    expect(leases[0].startDate).toBe('2024-01-01');
    expect(leases[0].endDate).toBe('2024-06-30');
    expect(readings[0].readingDate).toBe('2024-01-31');
  });
});
