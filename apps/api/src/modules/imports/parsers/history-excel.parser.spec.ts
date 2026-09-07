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
  it('拒绝空白模板，不会把填写说明当业务数据', () => {
    expect(() =>
      parser.parse(workbook('填写说明', [['规则'], ['示例']])),
    ).toThrow('没有可导入');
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
