import { migrationSheets } from '../migration-sheets';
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

describe('HistoryExcelParser（迁入工作簿）', () => {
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
      '填写说明',
      APARTMENT_IMPORT_SHEET_NAME,
      ROOMS_SHEET_NAME,
      LEASE_SHEET_NAME,
      OPENING_BILLS_SHEET_NAME,
    ]);
    const guide = XLSX.utils.sheet_to_json<string[]>(book.Sheets['填写说明'], {
      header: 1,
    });
    for (const { title, columns } of migrationSheets) {
      const [headers] = XLSX.utils.sheet_to_json<string[]>(book.Sheets[title], {
        header: 1,
      });
      expect(
        guide
          .filter((row) => row[0] === title && row.length >= 3)
          .map((row) => row[1]),
      ).toEqual(headers);
      columns.forEach((column, index) => {
        if (column.note)
          expect(guide).toContainEqual([
            title,
            headers[index],
            expect.any(String),
            column.note,
          ]);
        expect(
          (
            book.Sheets[title][
              XLSX.utils.encode_cell({ r: 0, c: index })
            ] as XLSX.CellObject
          ).c,
        ).toBeUndefined();
      });
    }
    expect(() => parser.parseMigrationWorkbook(template)).toThrow(
      '没有可迁入的数据',
    );
  });

  it('出租单元的房间数量在导出再导入时保留零值和空值', () => {
    const buffer = parser.buildMigrationWorkbook({
      apartments: [],
      leases: [],
      rooms: [
        {
          rowNumber: 2,
          apartmentCode: 'GY001',
          roomNo: '0101',
          status: '空置',
          bedroomCount: 1,
          livingRoomCount: 0,
        },
      ],
    });
    expect(parser.parseMigrationWorkbook(buffer).rooms).toEqual([
      {
        rowNumber: 2,
        apartmentCode: 'GY001',
        roomNo: '0101',
        status: '空置',
        bedroomCount: 1,
        livingRoomCount: 0,
        bathroomCount: undefined,
        vacantSince: undefined,
      },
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
      /未识别的工作表.*Sheet2.*公寓台账.*出租单元.*租约台账.*期初未结账单/,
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
      '填写说明',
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
});
