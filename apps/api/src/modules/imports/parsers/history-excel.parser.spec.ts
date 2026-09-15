import * as XLSX from 'xlsx';
import { HistoryExcelParser } from './history-excel.parser';
const parser = new HistoryExcelParser();
/** 构造真实工作簿测试可选表和数值格式。 */
function workbook(name: string, rows: unknown[][], formatRoom = false) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  if (formatRoom) sheet.B2.z = '000';
  XLSX.utils.book_append_sheet(book, sheet, name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
/** 构造多工作表工作簿，用于模板偏离与空白残留表 */
function multiSheetWorkbook(sheets: [string, unknown[][]][]) {
  const book = XLSX.utils.book_new();
  for (const [name, rows] of sheets)
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
describe('三类独立工作表解析', () => {
  it('只上传读数，保留格式化房号前导零', () => {
    const data = parser.parse(
      workbook(
        '抄表记录',
        [
          ['公寓名称', '房间号', '抄表日期', '水表读数'],
          ['公寓', 1, '2026-01-01', 100],
        ],
        true,
      ),
    );
    expect(data.leases).toEqual([]);
    expect(data.bills).toEqual([]);
    expect(data.readings[0].roomNo).toBe('001');
  });
  it('错误可选金额不变为空值，交给校验定位', () => {
    const data = parser.parse(
      workbook('抄表记录', [
        ['公寓名称', '房间号', '抄表日期', '水表读数'],
        ['公寓', '001', '2026-01-01', 'abc'],
      ]),
    );
    expect(Number.isNaN(data.readings[0].waterValue)).toBe(true);
  });
  it('拒绝空白模板并列出文件实际工作表', () => {
    expect(() =>
      parser.parse(workbook('填写说明', [['规则'], ['示例']])),
    ).toThrow(/未找到可用工作表：当前文件的工作表为「填写说明」/);
  });
  it('重复表头不能静默取最后一列', () => {
    expect(() =>
      parser.parse(
        workbook('抄表记录', [
          ['公寓名称', '房间号', '抄表日期', '水表读数', '水表读数'],
          ['公寓', '001', '2026-01-01', 1, 2],
        ]),
      ),
    ).toThrow('重复列名');
  });
});
describe('模板偏离必须报出', () => {
  it('未识别且非空的工作表指名报错，并提示模板工作表名', () => {
    expect(() =>
      parser.parse(
        multiSheetWorkbook([
          [
            '房租明细',
            [
              ['房间号', '租客姓名'],
              ['101', '张三'],
            ],
          ],
          [
            '抄表记录',
            [
              ['公寓名称', '房间号', '抄表日期', '水表读数'],
              ['公寓', '101', '2026-01-01', 100],
            ],
          ],
        ]),
      ),
    ).toThrow(/未识别的工作表「房租明细」/);
    expect(() =>
      parser.parse(
        multiSheetWorkbook([
          ['房租明细', [['房间号'], ['101']]],
          [
            '抄表记录',
            [
              ['公寓名称', '房间号', '抄表日期'],
              ['公寓', '101', '2026-01-01'],
            ],
          ],
        ]),
      ),
    ).toThrow(/租约台账、历史账单、抄表记录/);
  });
  it('多个未识别工作表一并列出', () => {
    expect(() =>
      parser.parse(
        multiSheetWorkbook([
          ['房租明细', [['房间号'], ['101']]],
          ['账单明细', [['账单编号'], ['B1']]],
          [
            '抄表记录',
            [
              ['公寓名称', '房间号', '抄表日期'],
              ['公寓', '101', '2026-01-01'],
            ],
          ],
        ]),
      ),
    ).toThrow(/未识别的工作表「房租明细」「账单明细」/);
  });
  it('三张业务表都改名时报出文件实际工作表名', () => {
    expect(() =>
      parser.parse(
        multiSheetWorkbook([
          ['房租明细', [['房间号'], ['101']]],
          ['账单明细', [['账单编号'], ['B1']]],
          ['水电读数', [['房间号'], ['101']]],
        ]),
      ),
    ).toThrow(/「房租明细」「账单明细」「水电读数」/);
  });
  it('空白残留工作表不报错', () => {
    const data = parser.parse(
      multiSheetWorkbook([
        ['Sheet1', []],
        [
          'Sheet2',
          [
            ['', ''],
            ['', ''],
          ],
        ],
        [
          '抄表记录',
          [
            ['公寓名称', '房间号', '抄表日期', '水表读数'],
            ['公寓', '101', '2026-01-01', 100],
          ],
        ],
      ]),
    );
    expect(data.readings).toHaveLength(1);
  });
  it('模板自带说明表与示例表继续被容忍', () => {
    const data = parser.parse(
      multiSheetWorkbook([
        [
          '填写说明',
          [
            ['项目', '填写规则'],
            ['金额', '空白为未知'],
          ],
        ],
        ['示例', [['房间号'], ['101']]],
        [
          '租约台账',
          [
            [
              '租约编号',
              '公寓名称',
              '房间号',
              '期限类型',
              '居住情况',
              '租约开始日期',
            ],
            ['L1', '公寓', '101', '固定期限', '在住', '2026-01-01'],
          ],
        ],
      ]),
    );
    expect(data.leases).toHaveLength(1);
  });
});
describe('缺列报错可自查', () => {
  it('报出缺少的必填列、当前表头与模板提示', () => {
    expect(() =>
      parser.parse(
        workbook('租约台账', [
          ['房号', '租客姓名'],
          ['101', '张三'],
        ]),
      ),
    ).toThrow(
      '「租约台账」缺少必填列：租约编号、期限类型、居住情况、公寓名称、房间号、租约开始日期（当前表头：房号、租客姓名）。请使用模板中的列名，不要修改表头',
    );
  });
  it('表头过长时只展示前十个', () => {
    const headers = Array.from(
      { length: 12 },
      (_, index) => `自定义列${index}`,
    );
    let message = '';
    try {
      parser.parse(
        workbook('抄表记录', [headers, ['公寓', '101', '2026-01-01']]),
      );
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(
      '自定义列0、自定义列1、自定义列2、自定义列3、自定义列4',
    );
    expect(message).toContain('自定义列9…');
    expect(message).not.toContain('自定义列10');
  });
});
describe('在线修正覆盖层', () => {
  const leaseBook = () =>
    workbook('租约台账', [
      [
        '租约编号',
        '期限类型',
        '居住情况',
        '公寓名称',
        '房间号',
        '租约开始日期',
        '租客姓名',
        '租金',
      ],
      ['L1', '固定期限', '在住', '公寓', '001', '2026-01-01', '张三', 1800],
    ]);
  it('覆盖已知行的字段值', () => {
    const data = parser.parse(leaseBook(), [
      { sheetName: '租约台账', rowNumber: 2, field: 'rentAmount', value: 1900 },
    ]);
    expect(data.leases[0].rentAmount).toBe(1900);
  });
  it('null 覆盖清空字段值', () => {
    const data = parser.parse(leaseBook(), [
      { sheetName: '租约台账', rowNumber: 2, field: 'tenantName', value: null },
    ]);
    expect(data.leases[0].tenantName).toBeNull();
  });
  it('未知工作表、未知字段与未知行号安全忽略', () => {
    const data = parser.parse(leaseBook(), [
      { sheetName: '未知表', rowNumber: 2, field: 'rentAmount', value: 1 },
      { sheetName: '租约台账', rowNumber: 2, field: 'noSuchField', value: 1 },
      { sheetName: '租约台账', rowNumber: 999, field: 'rentAmount', value: 1 },
    ]);
    expect(data.leases[0].rentAmount).toBe(1800);
  });
  it('不传覆盖层与传空数组等价', () => {
    expect(parser.parse(leaseBook())).toEqual(parser.parse(leaseBook(), []));
  });
});
