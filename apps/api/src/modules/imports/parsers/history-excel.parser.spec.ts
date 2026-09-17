import * as XLSX from 'xlsx';
import { HistoryExcelParser, ISSUES_SHEET_NAME } from './history-excel.parser';
import { IMPORT_COLUMNS } from '../history-columns';
import { LEASE_SHEET_NAME } from '../types/history-row.type';

const parser = new HistoryExcelParser();

/** 按模板列构造单行工作簿；extraSheets 可附加额外工作表 */
function workbook(
  rows: Record<string, unknown>[],
  extraSheets: Record<string, unknown[][]> = {},
): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    book,
    XLSX.utils.aoa_to_sheet([
      IMPORT_COLUMNS.map((column) => column.header),
      ...rows.map((row) =>
        IMPORT_COLUMNS.map((column) => row[column.field] ?? null),
      ),
    ]),
    LEASE_SHEET_NAME,
  );
  for (const [name, rows] of Object.entries(extraSheets))
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

const sampleRow = {
  leaseRef: '',
  apartmentName: '阳光公寓',
  roomNo: '0101',
  tenantName: '张三',
  tenantPhone: '19900000000',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  rentAmount: 1800,
  depositAmount: 3600,
  waterUnitPrice: 4.5,
  waterBaseline: 128,
  note: '备注',
};

describe('HistoryExcelParser', () => {
  it('解析模板列并按字段映射行数据，行号与 Excel 展示一致', () => {
    const rows = parser.parse(workbook([sampleRow]), IMPORT_COLUMNS);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      rowNumber: 2,
      apartmentName: '阳光公寓',
      rentAmount: 1800,
      startDate: '2026-01-01',
    });
  });

  it('模板本身（只有表头）可被构建并解析为空', () => {
    const template = parser.buildWorkbook([], IMPORT_COLUMNS);
    expect(parser.parse(template, IMPORT_COLUMNS)).toEqual([]);
    const book = parser.readWorkbook(template);
    expect(book.SheetNames).toEqual([LEASE_SHEET_NAME]);
  });

  it('带编号导出行可与校验问题表共存下载', () => {
    const buffer = parser.buildWorkbook(
      [{ rowNumber: 2, leaseRef: 'ZL0001', apartmentName: '阳光公寓' }],
      IMPORT_COLUMNS,
      [{ rowNumber: 2, field: 'roomNo', message: '房间号必填' }],
    );
    const book = parser.readWorkbook(buffer);
    expect(book.SheetNames).toEqual([LEASE_SHEET_NAME, ISSUES_SHEET_NAME]);
    expect(parser.parse(buffer, IMPORT_COLUMNS)).toHaveLength(1);
  });

  it('多工作表导出按规格命名并保留表头与数据行', () => {
    const buffer = parser.buildSheetsWorkbook([
      { name: '公寓', headers: ['公寓名称'], rows: [['阳光公寓']] },
      { name: '租约', headers: ['房间号'], rows: [] },
    ]);
    const book = parser.readWorkbook(buffer);
    expect(book.SheetNames).toEqual(['公寓', '租约']);
    expect(
      XLSX.utils.sheet_to_json(book.Sheets['公寓'], { header: 1 }),
    ).toEqual([['公寓名称'], ['阳光公寓']]);
  });

  it('缺少模板工作表时指名报错', () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([['任意']]),
      'Sheet1',
    );
    const buffer = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    expect(() => parser.parse(buffer, IMPORT_COLUMNS)).toThrow('租约台账');
  });

  it('携带内容的未知工作表报错，空白残留工作表放过', () => {
    const buffer = workbook([sampleRow], { Sheet2: [['x']] });
    expect(() => parser.parse(buffer, IMPORT_COLUMNS)).toThrow(
      '未识别的工作表',
    );
    const tolerant = workbook([sampleRow], { Sheet2: [] });
    expect(parser.parse(tolerant, IMPORT_COLUMNS)).toHaveLength(1);
  });

  it('缺少必填列时报出缺失列与当前表头', () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['公寓名称', '房间号'],
        ['阳光公寓', '0101'],
      ]),
      LEASE_SHEET_NAME,
    );
    const buffer = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    expect(() => parser.parse(buffer, IMPORT_COLUMNS)).toThrow(
      /缺少必填列：租约开始日期、租金/,
    );
  });

  it('纯空白单元格视为留空，不产生空串字段', () => {
    const rows = parser.parse(
      workbook([{ ...sampleRow, tenantName: '   ', leaseRef: undefined }]),
      IMPORT_COLUMNS,
    );
    expect(rows[0].tenantName).toBeUndefined();
    expect(rows[0].leaseRef).toBeUndefined();
  });
});
