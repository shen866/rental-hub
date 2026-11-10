import { buildSystemExportSheets } from './system-data-export';

describe('buildSystemExportSheets', () => {
  it('按输入领域顺序生成工作表', () => {
    const sheets = buildSystemExportSheets({
      apartments: [],
      rooms: [],
      bills: [],
    });
    expect(sheets.map((sheet) => sheet.name)).toEqual([
      'apartments',
      'rooms',
      'bills',
    ]);
  });

  it('展开标量与日期，并以 JSON 保留全部关联对象', () => {
    const createdAt = new Date('2026-01-02T03:04:05.000Z');
    const [sheet] = buildSystemExportSheets({
      apartments: [
        {
          id: 'a1',
          name: '阳光公寓',
          createdAt,
          rooms: [{ id: 'r1', roomNo: '0101' }],
        },
      ],
    });
    expect(sheet.headers).toEqual(['id', 'name', 'createdAt', 'relations']);
    expect(sheet.rows[0][0]).toBe('a1');
    expect(sheet.rows[0][1]).toBe('阳光公寓');
    expect(sheet.rows[0][2]).toBe(createdAt.toISOString());
    expect(JSON.parse(String(sheet.rows[0][3]))).toEqual({
      rooms: [{ id: 'r1', roomNo: '0101' }],
    });
  });

  it('不同记录的标量字段取并集，缺失字段留空', () => {
    const [sheet] = buildSystemExportSheets({
      bills: [
        { id: 'b1', totalAmount: 1000 },
        { id: 'b2', paidAmount: 200 },
      ],
    });
    expect(sheet.headers).toEqual([
      'id',
      'totalAmount',
      'paidAmount',
      'relations',
    ]);
    expect(sheet.rows[1].slice(0, 3)).toEqual(['b2', undefined, 200]);
  });
});
