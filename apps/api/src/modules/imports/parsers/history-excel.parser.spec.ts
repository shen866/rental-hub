import { strFromU8, unzipSync } from 'fflate';
import { migrationColumnTitle } from './migration-sheet-style';
import * as XLSX from 'xlsx';
import { APARTMENT_IMPORT_COLUMNS } from '../sheets/apartment-import-columns';
import { migrationSheets } from '../sheets/migration-sheets';
import { IMPORT_COLUMNS } from '../sheets/lease-import-columns';
import { HistoryExcelParser, ISSUES_SHEET_NAME } from './history-excel.parser';
import { APARTMENT_IMPORT_SHEET_NAME } from '../types/apartment-row.type';
import { LEASE_SHEET_NAME } from '../types/history-row.type';
import {
  OPENING_BILLS_SHEET_NAME,
  ROOMS_SHEET_NAME,
} from '../sheets/operation-import-columns';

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
  it('租金填文字时保留可纠错的原行和相邻正常租约', () => {
    const { leases } = parser.parseMigrationWorkbook(
      workbook({
        apartments: [sampleApartmentRow],
        leases: [
          { ...sampleLeaseRow, rentAmount: '待定' },
          { ...sampleLeaseRow, roomNo: '0102' },
        ],
      }),
    );
    expect(leases).toHaveLength(2);
    expect(leases[0]).toMatchObject({ rowNumber: 2, roomNo: '0101' });
    expect(leases[0].rentAmount).toBeUndefined();
    expect(leases[1]).toMatchObject({
      rowNumber: 3,
      roomNo: '0102',
      rentAmount: 1800,
    });
  });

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

  it('租约模板用颜色区分必填项，支持用户在任意位置新增月费列并往返保留空值和零', () => {
    const book = parser.readWorkbook(parser.buildMigrationTemplate());
    const sheet = book.Sheets[LEASE_SHEET_NAME];
    const [groups, headers] = XLSX.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
    });
    expect(groups.filter(Boolean).map((cell) => cell.split('\n')[0])).toEqual([
      '房间与租客',
      '租期与租金',
      '账务与钥匙交接',
      '水电计费',
      '附加月费',
    ]);
    expect(
      sheet['!merges']?.map((range) => XLSX.utils.encode_range(range)),
    ).toEqual(['A1:C1', 'D1:I1', 'J1:M1', 'N1:Q1', 'R1:T1']);
    expect(sheet['!autofilter']?.ref).toBe('A2:T3');
    expect(headers).toHaveLength(20);
    for (const removed of [
      '紧急联系人',
      '其他周期费用JSON',
      '合同外月费约定JSON',
      '网费最后使用日',
      '网费已出账至日期',
    ])
      expect(headers).not.toContain(removed);
    const styles = strFromU8(
      unzipSync(parser.buildMigrationTemplate())['xl/worksheets/sheet3.xml'],
    );
    const headerStyle = (address: string) =>
      new RegExp(`<c r="${address}"[^>]* s="(\\d+)"`).exec(styles)?.[1];
    expect(headerStyle('A2')).toBeDefined();
    expect(headerStyle('A2')).not.toEqual(headerStyle('B2'));
    const names = ['车位费', ...headers, '保洁费'];
    book.Sheets[LEASE_SHEET_NAME] = XLSX.utils.aoa_to_sheet([
      [null, ...groups],
      names,
      [100, '101'],
      [null, '102', ...Array(headers.length - 1).fill(null), 0],
    ]);
    const parsed = parser.parseMigrationWorkbook(
      XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer,
    );
    expect(parsed.leases.map((row) => row.monthlyFees)).toEqual([
      [{ name: '车位费', amount: 100 }],
      [{ name: '保洁费', amount: 0 }],
    ]);
    expect(
      parser.parseMigrationWorkbook(parser.buildMigrationWorkbook(parsed))
        .leases,
    ).toEqual(parsed.leases);
  });

  it('在线填写按模板顺序展示每个可编辑字段和分组提示', () => {
    const book = parser.readWorkbook(parser.buildMigrationTemplate());
    for (const config of migrationSheets) {
      const ordered = config.sections.flatMap((section) => section.fields);
      const labels = new Map(
        config.columns.map((col) => [col.field, migrationColumnTitle(col)]),
      );
      expect([...ordered].sort()).toEqual([...labels.keys()].sort());
      const sheet = book.Sheets[config.title];
      const table = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
      if (config.key === 'apartments') {
        const titles = new Set(labels.values());
        expect(table.flat().filter((value) => titles.has(value))).toEqual(
          ordered.map((field) => labels.get(field)),
        );
      } else {
        expect(table[1].filter(Boolean)).toEqual(
          ordered.map((field) => labels.get(field)),
        );
        expect(
          table[0].filter(Boolean).map((value) => value.split('\n')[0]),
        ).toEqual(config.sections.map((section) => section.title));
        expect(config.sections.every((section) => section.note)).toBe(true);
      }
    }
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
      [['D14', '月付']],
      [['E3:E1002', '待生效,空置,待入住,待退房,已租,已退出']],
      [
        ['H3:H1002', '月付'],
        ['F3:F1002', '是,否'],
      ],
      [['A3:A1002', '应收,应付']],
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
    expect(sheet.I3.v).toBe('租金');
    expect(sheet.J3.v).toBe('租赁费用');
    expect(sheet.J12.v).toBe('其他支出');
    const xml = strFromU8(unzipSync(buffer)['xl/worksheets/sheet4.xml']);
    expect(xml).toContain(
      'sqref="D3:D1002"><formula1>IF($A3="应收",$I$3:$I$8,IF($A3="应付",$J$3:$J$12,$I$1))</formula1>',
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

  it('房间的房间数量在导出再导入时保留零值和空值', () => {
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
        rowNumber: 3,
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
      /未识别的工作表.*Sheet2.*公寓台账.*房间.*租约台账.*账单/,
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
    expect(issues[2]).toEqual(['租约台账', 3, '房间号', '请填写房间号']);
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
