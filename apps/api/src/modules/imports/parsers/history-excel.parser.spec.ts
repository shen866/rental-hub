import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as XLSX from 'xlsx';
import { HistoryExcelParser } from './history-excel.parser';

describe('HistoryExcelParser', () => {
  let parser: HistoryExcelParser;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [HistoryExcelParser],
    }).compile();
    parser = module.get(HistoryExcelParser);
  });

  function buildBuffer(rows: unknown[][]): Buffer {
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, sheet, '月度台账');
    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  it('应解析有效月度台账', () => {
    const buffer = buildBuffer([
      ['公寓名称', '房间号', '租客姓名', '租客手机号', '账单年月', '租金'],
      ['阳光花园', '101', '张三', '13800138000', '2024-03', 1500],
    ]);

    const rows = parser.parse(buffer);
    expect(rows).toHaveLength(1);
    expect(rows[0].apartmentName).toBe('阳光花园');
    expect(rows[0].roomNo).toBe('101');
    expect(rows[0].tenantPhone).toBe('13800138000');
    expect(rows[0].rentAmount).toBe(1500);
  });

  it('缺少必填列时应抛出异常', () => {
    const buffer = buildBuffer([
      ['公寓名称', '房间号'],
      ['阳光花园', '101'],
    ]);

    expect(() => parser.parse(buffer)).toThrow(BadRequestException);
  });

  it('空数据时应抛出异常', () => {
    const buffer = buildBuffer([
      ['公寓名称', '房间号', '租客姓名', '租客手机号', '账单年月', '租金'],
    ]);

    expect(() => parser.parse(buffer)).toThrow(BadRequestException);
  });

  it('应跳过空行', () => {
    const buffer = buildBuffer([
      ['公寓名称', '房间号', '租客姓名', '租客手机号', '账单年月', '租金'],
      ['阳光花园', '101', '张三', '13800138000', '2024-03', 1500],
      ['', '', '', '', '', ''],
      ['康桥丽景', '202', '李四', '13900139000', '2024-04', 2000],
    ]);

    const rows = parser.parse(buffer);
    expect(rows).toHaveLength(2);
    expect(rows[1].apartmentName).toBe('康桥丽景');
  });

  it('非法 Excel 文件时应抛出异常', () => {
    expect(() => parser.parse(Buffer.from('not excel'))).toThrow(
      BadRequestException,
    );
  });
});
