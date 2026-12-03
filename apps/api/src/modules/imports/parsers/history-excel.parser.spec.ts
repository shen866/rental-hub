import { strFromU8, unzipSync } from 'fflate';
import { migrationColumnTitle } from './migration-sheet-style';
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
};

describe('HistoryExcelParser（迁入工作簿）', () => {
  it('按两个工作表的列解析行数据，各表行号独立且与 Excel 展示一致', () => {
    const rows = parser.parseMigrationWorkbook(
      workbook({
        apartments: [sampleApartmentRow],
        leases: [sampleLeaseRow],
      }),
    );
    expect(rows.apartments).toHaveLength(1);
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

  it('上传包含两套公寓的文件时提示拆分', () => {
    const buffer = workbook({
      apartments: [
        sampleApartmentRow,
        { ...sampleApartmentRow, apartmentCode: 'GY002' },
      ],
      leases: [],
    });
    expect(() => parser.parseMigrationWorkbook(buffer)).toThrow(
      '请按公寓拆分文件',
    );
  });

  it('将下拉规则写入公寓输入格和全部可迁入的明细行', () => {
    const sheets = unzipSync(parser.buildMigrationTemplate());
    const expected = [
      [['D14', '月付,季付,年付']],
      [['E2:E1001', '待生效,空置,待入住,待退房,已租,已退出']],
      [
        ['A2:A1001', '月付,季付,年付'],
        ['V2:V1001', '是,否'],
      ],
      [['A2:A1001', '应收,应付']],
    ];
    expected.forEach((rules, i) => {
      const xml = strFromU8(sheets[`xl/worksheets/sheet${i + 1}.xml`]);
      for (const [range, list] of rules)
        expect(xml).toContain(
          `sqref="${range}"><formula1>"${list}"</formula1>`,
        );
    });
  });

  it('费用类型按当前行方向引用隐藏候选区域', () => {
    const buffer = parser.buildMigrationTemplate();
    const sheet = parser.readWorkbook(buffer).Sheets['账单'];
    expect(sheet.H2.v).toBe('租金');
    expect(sheet.I2.v).toBe('租赁费用');
    expect(sheet.I11.v).toBe('其他支出');
    const xml = strFromU8(unzipSync(buffer)['xl/worksheets/sheet4.xml']);
    expect(xml).toContain(
      'sqref="C2:C1001"><formula1>IF($A2="应收",$H$2:$H$7,IF($A2="应付",$I$2:$I$11,$H$1))</formula1>',
    );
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
    const form = book.Sheets[APARTMENT_IMPORT_SHEET_NAME];
    expect(form.A1.v).toContain('填写说明');
    expect(form.A2.v).toBe('公寓迁入登记表');
    for (const sheet of Object.values(book.Sheets)) {
      for (const [address, cell] of Object.entries(sheet)) {
        if (address.startsWith('!')) continue;
        expect([
          '备注',
          '公寓编号',
          '租约编号',
          '新建租约编号',
          '来源账单标识',
        ]).not.toContain(String(cell.v).replace(/^\* /, ''));
        expect(cell.c).toBeUndefined();
      }
    }
    expect(form['!merges']?.length).toBeGreaterThan(1);
    for (const column of APARTMENT_IMPORT_COLUMNS.filter(
      (column) => !column.systemManaged,
    )) {
      expect(
        Object.values(form).some(
          (cell) => cell?.v === migrationColumnTitle(column),
        ),
      ).toBe(true);
    }
    expect(book.Sheets[ROOMS_SHEET_NAME]['!autofilter']).toBeDefined();
    expect(() => parser.parseMigrationWorkbook(template)).toThrow(
      '没有可迁入的数据',
    );
  });

  it('表单录入保留编号、日期和零费率，并提示布局外的内容', () => {
    const book = parser.readWorkbook(parser.buildMigrationTemplate());
    const form = book.Sheets[APARTMENT_IMPORT_SHEET_NAME];
    form.A6 = { t: 's', v: '001' };
    form.A10 = { t: 'n', v: 0 };
    form.A14 = { t: 'n', v: 46037, z: 'yyyy-mm-dd' };
    const parse = () =>
      parser.parseMigrationWorkbook(
        XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
      );
    expect(parse().apartments[0]).toMatchObject({
      apartmentName: '001',
      defaultWaterUnitPrice: 0,
      startDate: '2026-01-15',
    });
    XLSX.utils.sheet_add_aoa(form, [['第二套公寓']], { origin: 'A23' });
    expect(parse).toThrow('A23 超出填写区域');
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
      /未识别的工作表.*Sheet2.*公寓台账.*出租单元.*租约台账.*账单/,
    );
    const tolerant = workbook(
      { apartments: [sampleApartmentRow], leases: [sampleLeaseRow] },
      {
        Sheet2: [],
        [ISSUES_SHEET_NAME]: [['工作表', '位置', '列名', '原因与修正建议']],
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
    expect(issues[0]).toEqual(['工作表', '位置', '列名', '原因与修正建议']);
    expect(issues[1]).toEqual(['公寓台账', 'B6', '公寓地址', '请填写公寓地址']);
    expect(issues[2]).toEqual(['租约台账', 2, '房间号', '请填写房间号']);
    // 回传文件可重新上传（校验问题表被放过）
    const reparsed = parser.parseMigrationWorkbook(buffer);
    expect(reparsed.apartments).toHaveLength(1);
    expect(reparsed.leases).toHaveLength(1);
  });

  it('纯空白单元格视为留空，不产生空串字段', () => {
    const rows = parser.parseMigrationWorkbook(
      workbook({
        apartments: [{ ...sampleApartmentRow, landlordPhone: '   ' }],
        leases: [{ ...sampleLeaseRow, tenantName: '   ', leaseRef: undefined }],
      }),
    );
    expect(rows.apartments[0].landlordPhone).toBeUndefined();
    expect(rows.leases[0].tenantName).toBeUndefined();
    expect(rows.leases[0].leaseRef).toBeUndefined();
  });
});
