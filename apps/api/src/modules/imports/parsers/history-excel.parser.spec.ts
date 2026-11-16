import * as XLSX from 'xlsx';
import { APARTMENT_IMPORT_COLUMNS } from '../apartment-import-columns';
import { IMPORT_COLUMNS } from '../history-columns';
import { HistoryExcelParser, ISSUES_SHEET_NAME } from './history-excel.parser';
import { APARTMENT_IMPORT_SHEET_NAME } from '../types/apartment-row.type';
import { LEASE_SHEET_NAME } from '../types/history-row.type';
import {
  OPENING_BILLS_SHEET_NAME,
  ROOMS_SHEET_NAME,
} from '../types/operation-import-row.type';

const parser = new HistoryExcelParser();

/** Excel 输入行：按列字段取值，行号由解析器赋予（与真实文件一致） */
type WorkbookInput = {
  apartments: Array<Record<string, unknown>>;
  leases: Array<Record<string, unknown>>;
};

/** 按两个工作表的模板列构造双工作表工作簿；extraSheets 可附加额外工作表 */
function workbook(
  rows: WorkbookInput,
  extraSheets: Record<string, unknown[][]> = {},
): Buffer {
  const book = XLSX.utils.book_new();
  const append = (
    name: string,
    columns: Array<{ field: string; header: string }>,
    list: Array<Record<string, unknown>>,
  ) =>
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        columns.map((column) => column.header),
        ...list.map((row) =>
          columns.map((column) => row[column.field] ?? null),
        ),
      ]),
      name,
    );
  append(
    APARTMENT_IMPORT_SHEET_NAME,
    APARTMENT_IMPORT_COLUMNS,
    rows.apartments,
  );
  append(LEASE_SHEET_NAME, IMPORT_COLUMNS, rows.leases);
  for (const [name, sheetRows] of Object.entries(extraSheets))
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet(sheetRows),
      name,
    );
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

const sampleApartmentRow = {
  apartmentCode: 'GY001',
  apartmentName: '阳光公寓',
  landlordName: '李四',
  startDate: '2024-03-01',
  endDate: '2027-02-28',
  rentAmount: 5000,
};

const sampleLeaseRow = {
  leaseRef: '',
  apartmentCode: 'GY001',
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

describe('HistoryExcelParser（合并迁入双工作表）', () => {
  it('按两个工作表的列解析行数据，各表行号独立且与 Excel 展示一致', () => {
    const rows = parser.parseMigrationWorkbook(
      workbook({
        apartments: [
          sampleApartmentRow,
          { ...sampleApartmentRow, apartmentCode: 'GY002' },
        ],
        leases: [sampleLeaseRow],
      }),
    );
    expect(rows.apartments).toHaveLength(2);
    expect(rows.apartments[0]).toMatchObject({
      rowNumber: 2,
      apartmentCode: 'GY001',
      apartmentName: '阳光公寓',
      rentAmount: 5000,
    });
    expect(rows.leases).toHaveLength(1);
    expect(rows.leases[0]).toMatchObject({
      rowNumber: 2,
      apartmentCode: 'GY001',
      rentAmount: 1800,
      startDate: '2026-01-01',
    });
  });

  it('模板包含四张业务表，全部为空时拒绝迁入', () => {
    const template = parser.buildMigrationTemplate();
    const book = parser.readWorkbook(template);
    expect(book.SheetNames).toEqual([
      APARTMENT_IMPORT_SHEET_NAME,
      ROOMS_SHEET_NAME,
      LEASE_SHEET_NAME,
      OPENING_BILLS_SHEET_NAME,
    ]);
    const statusHeader = book.Sheets[ROOMS_SHEET_NAME].F1 as XLSX.CellObject;
    expect(statusHeader.c?.[0].t).toBe(
      '当前房态须为待生效、空置、已租、已退出',
    );
    expect(() => parser.parseMigrationWorkbook(template)).toThrow(
      '没有可迁入的数据',
    );
  });

  it('新版工作簿保留 0 和空白数量，旧户型列可转换为数量', () => {
    const legacy = parser.parseMigrationWorkbook(
      workbook(
        { apartments: [], leases: [] },
        {
          [ROOMS_SHEET_NAME]: [
            ['公寓编号', '房间号', '户型', '当前房态'],
            ['GY001', '0101', '两室一厅１卫', '可出租'],
            ['GY001', '0102', '单间', '可出租'],
            ['GY001', '0103', '待补录', '可出租'],
          ],
        },
      ),
    );
    expect(legacy.rooms).toEqual([
      {
        rowNumber: 2,
        apartmentCode: 'GY001',
        roomNo: '0101',
        status: '可出租',
        bedroomCount: 2,
        livingRoomCount: 1,
        bathroomCount: 1,
      },
      {
        rowNumber: 3,
        apartmentCode: 'GY001',
        roomNo: '0102',
        status: '可出租',
        bedroomCount: 1,
        livingRoomCount: 0,
      },
      {
        rowNumber: 4,
        apartmentCode: 'GY001',
        roomNo: '0103',
        status: '可出租',
      },
    ]);
    const buffer = parser.buildMigrationWorkbook(legacy);
    const sheet = parser.readWorkbook(buffer).Sheets[ROOMS_SHEET_NAME];
    const [headers] = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    expect(headers).toEqual(
      expect.arrayContaining(['卧室数', '起居室数', '卫生间数']),
    );
    expect(headers).not.toContain('户型');
    const reparsed = parser.parseMigrationWorkbook(buffer).rooms;
    expect(
      reparsed?.map(({ bedroomCount, livingRoomCount, bathroomCount }) => [
        bedroomCount,
        livingRoomCount,
        bathroomCount,
      ]),
    ).toEqual([
      [2, 1, 1],
      [1, 0, undefined],
      [undefined, undefined, undefined],
    ]);
  });

  it('所有业务表均为空时报错', () => {
    expect(() =>
      parser.parseMigrationWorkbook(workbook({ apartments: [], leases: [] })),
    ).toThrow('没有可迁入的数据');
  });

  it('仅租约台账为空（公寓行存在）时放行', () => {
    const rows = parser.parseMigrationWorkbook(
      workbook({ apartments: [sampleApartmentRow], leases: [] }),
    );
    expect(rows.apartments).toHaveLength(1);
    expect(rows.leases).toEqual([]);
  });

  it('缺少任一业务工作表时指名报错', () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([IMPORT_COLUMNS.map((column) => column.header)]),
      LEASE_SHEET_NAME,
    );
    const buffer = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    expect(() => parser.parseMigrationWorkbook(buffer)).toThrow('公寓台账');
  });

  it('携带内容的未知工作表报错，空白残留工作表与校验问题表放过', () => {
    const buffer = workbook(
      { apartments: [sampleApartmentRow], leases: [sampleLeaseRow] },
      { Sheet2: [['x']] },
    );
    expect(() => parser.parseMigrationWorkbook(buffer)).toThrow(
      '未识别的工作表',
    );
    const tolerant = workbook(
      { apartments: [sampleApartmentRow], leases: [sampleLeaseRow] },
      {
        Sheet2: [],
        [ISSUES_SHEET_NAME]: [['工作表', '行号', '列名', '原因与修正建议']],
      },
    );
    const rows = parser.parseMigrationWorkbook(tolerant);
    expect(rows.apartments).toHaveLength(1);
    expect(rows.leases).toHaveLength(1);
  });

  it('缺少必填列时报出缺失列与当前表头', () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        APARTMENT_IMPORT_COLUMNS.map((column) => column.header),
        [sampleApartmentRow.apartmentCode, sampleApartmentRow.apartmentName],
      ]),
      APARTMENT_IMPORT_SHEET_NAME,
    );
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['公寓编号', '房间号'],
        ['GY001', '0101'],
      ]),
      LEASE_SHEET_NAME,
    );
    const buffer = XLSX.write(book, {
      type: 'buffer',
      bookType: 'xlsx',
    }) as Buffer;
    expect(() => parser.parseMigrationWorkbook(buffer)).toThrow(
      /缺少必填列：租约开始日期、租金/,
    );
  });

  it('批次下载为四表工作簿，校验问题表带工作表列', () => {
    const buffer = parser.buildMigrationWorkbook(
      {
        apartments: [
          { rowNumber: 2, apartmentCode: 'GY001', apartmentName: '阳光公寓' },
        ],
        leases: [{ rowNumber: 2, leaseRef: 'ZL0001', apartmentCode: 'GY001' }],
      },
      [
        {
          rowNumber: 2,
          sheet: 'apartments',
          field: 'address',
          message: '请填写公寓地址',
        },
        {
          rowNumber: 2,
          sheet: 'leases',
          field: 'roomNo',
          message: '请填写房间号',
        },
      ],
    );
    const book = parser.readWorkbook(buffer);
    expect(book.SheetNames).toEqual([
      APARTMENT_IMPORT_SHEET_NAME,
      ROOMS_SHEET_NAME,
      LEASE_SHEET_NAME,
      OPENING_BILLS_SHEET_NAME,
      ISSUES_SHEET_NAME,
    ]);
    const issues = XLSX.utils.sheet_to_json<unknown[]>(
      book.Sheets[ISSUES_SHEET_NAME],
      { header: 1 },
    );
    expect(issues[0]).toEqual(['工作表', '行号', '列名', '原因与修正建议']);
    expect(issues[1]).toEqual(['公寓台账', 2, '公寓地址', '请填写公寓地址']);
    expect(issues[2]).toEqual(['租约台账', 2, '房间号', '请填写房间号']);
    // 回传文件可重新上传（校验问题表被放过）
    const reparsed = parser.parseMigrationWorkbook(buffer);
    expect(reparsed.apartments).toHaveLength(1);
    expect(reparsed.leases).toHaveLength(1);
  });

  it('纯空白单元格视为留空，不产生空串字段', () => {
    const rows = parser.parseMigrationWorkbook(
      workbook({
        apartments: [{ ...sampleApartmentRow, note: '   ' }],
        leases: [{ ...sampleLeaseRow, tenantName: '   ', leaseRef: undefined }],
      }),
    );
    expect(rows.apartments[0].note).toBeUndefined();
    expect(rows.leases[0].tenantName).toBeUndefined();
    expect(rows.leases[0].leaseRef).toBeUndefined();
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
});
