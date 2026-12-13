import * as XLSX from 'xlsx';
import { recognize } from './reader';
import { applyReview } from './regions';
import { decideReview } from './decision';
import type { SmartReviewDto, SmartActionDto } from '../dto/smart-review.dto';

function file(sheet: XLSX.WorkSheet) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, '测试');
  return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
}

const change = (smart: SmartReviewDto, input: Partial<SmartActionDto>) => {
  applyReview(smart, {
    digest: 'test',
    updatedAt: '',
    sheet: '测试',
    action: 'region',
    target: 'leases',
    layout: 'row',
    header: 1,
    start: 2,
    ...input,
  });
  return decideReview(smart);
};

describe('正式来源决策', () => {
  jest.setTimeout(35000);
  it('同表有实收金额时，房号和租客不能自动建立租约', async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['房号', '承租人', '本月实收'],
      ['A01', '甲', 3000],
      ['B02', '乙', 2000],
    ]);
    const smart = await recognize(file(ws));
    const result = decideReview(smart);
    expect(result.rows.leases).toHaveLength(0);
    expect(smart.sheets[0].regions[0].target).toBeUndefined();
    expect(result.issues.length).toBeGreaterThan(0);
  });
  it('住户和租赁押金共同佐证月租，收款语境下仍需确认', async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['房号', '承租人', '租赁押金', '月租'],
      ['A01', '甲', 3000, 2100],
      ['B02', '乙', 2000, 1900],
    ]);
    const smart = await recognize(file(ws));
    const [sheet] = smart.sheets;
    decideReview(smart);
    expect(sheet.regions[0].records[0].fields.at(-1)?.status).toBe(
      'auto_accepted',
    );
    sheet.name = '收款记录';
    decideReview(smart);
    expect(sheet.regions[0].records[0].fields.at(-1)?.code).toBe('conflict');
  });
  it('拒绝异常压缩包、过大文件、越界和覆盖数据的合并', async () => {
    await expect(recognize(Buffer.from('bad'))).rejects.toThrow();
    await expect(recognize(Buffer.alloc(5 * 1024 * 1024 + 1))).rejects.toThrow(
      '5 MB',
    );
    const sheet = XLSX.utils.aoa_to_sheet([['甲', '乙']]);
    sheet['!merges'] = [XLSX.utils.decode_range('A1:B1')];
    await expect(recognize(file(sheet))).rejects.toThrow('覆盖数据');
    sheet['!merges'] = [XLSX.utils.decode_range('A1:A1003')];
    await expect(recognize(file(sheet))).rejects.toThrow('合并范围');
  });
  it('保留零、格式化房号、隐藏行与公式缓存，批量映射不能信任公式', async () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['房号', '租客姓名', '租金'],
      [1, '甲', 0],
      [2, '乙', 500],
    ]);
    ws.A2.z = '000';
    ws.C2.f = '1-1';
    ws['!rows'] = [{}, {}, { hidden: true }];
    const smart = await recognize(file(ws));
    const sheet = smart.sheets[0];
    sheet.regions = [];
    const range = 'A1:C3';
    change(smart, { nextRange: range });
    const [one, two] = sheet.regions[0].records;
    const action = {
      action: 'field' as const,
      record: one.id,
      range,
      field: 'rentAmount',
      label: 'C1',
      ref: 'C2',
    };
    change(smart, { ...action, bulk: true });
    expect(sheet.cells.find((c) => c.ref === 'C2')).toMatchObject({
      formula: '1-1',
      raw: 0,
      status: 'blocked',
    });
    expect(two.fields[2].code).toBe('hidden');
    change(smart, { ...action, label: 'A1', ref: 'A2', field: 'roomNo' });
    const result = change(smart, { ...action, correction: '0' });
    expect(result.rows.leases[0]).toMatchObject({
      roomNo: '001',
      rentAmount: 0,
    });
    smart.confirmedLinks = 'old';
    expect(
      change(smart, { action: 'excludeRecord', range, record: two.id }).rows
        .leases,
    ).toHaveLength(1);
    expect(smart.confirmedLinks).toBeUndefined();
    change(smart, { range, nextRange: range });
    expect(sheet.regions[0].records[0].fields[2].code).toBe('formula');
    expect(sheet.regions[0].records[1].excluded).toBeUndefined();
    expect(
      change(smart, {
        action: 'supplement',
        range,
        record: one.id,
        field: 'depositAmount',
        correction: '1.012',
      }).issues.join(),
    ).toContain('补录字段');
  });
  it('降级时允许补充表单标签，拒绝越界和非文本来源', async () => {
    const smart = await recognize(
      file(XLSX.utils.aoa_to_sheet([['自拟名称', 500]])),
    );
    const sheet = smart.sheets[0];
    sheet.degraded = true;
    sheet.regions = [];
    const op = { nextRange: 'A1:B1', layout: 'form' as const };
    expect(() => change(smart, { ...op, label: 'B1' })).toThrow('文本标签格');
    expect(() => change(smart, { ...op, label: 'C1' })).toThrow('文本标签格');
    change(smart, { ...op, label: 'A1' });
    expect(sheet.regions[0].records[0].fields[0]).toMatchObject({
      code: 'mapping',
      ref: 'B1',
    });
  });
  it('同额异址保留两个候选，选定后剩余来源仍需单独处理', async () => {
    const smart = await recognize(
      file(XLSX.utils.aoa_to_sheet([['租金：', 500], [500]])),
    );
    const sheet = smart.sheets[0];
    sheet.regions = [];
    const range = 'A1:B2';
    change(smart, { nextRange: range, layout: 'form' });
    const rec = sheet.regions[0].records[0];
    expect(rec.fields[0]).toMatchObject({
      candidates: ['B1', 'A2'],
      code: 'source',
    });
    const op = {
      action: 'field' as const,
      range,
      record: rec.id,
      label: 'A1',
      field: 'rentAmount',
    };
    expect(() => change(smart, { ...op, ref: 'B2' })).toThrow();
    const result = change(smart, { ...op, ref: 'B1' });
    expect(result.issues.join()).toContain('A2 未解释');
    expect(result.rows.leases[0].rentAmount).toBe(500);
    change(smart, { action: 'excludeCell', ref: 'A2' });
    expect(sheet.cells.find((c) => c.ref === 'A2')?.status).toBe('excluded');
    change(smart, { ...op, action: 'reset' });
    expect(rec.fields[0].code).toBe('source');
    sheet.regions[0].confirmed = false;
    sheet.degraded = true;
    expect(decideReview(smart).rows.leases).toHaveLength(0);
    expect(sheet.regions[0].issue).toContain('模型不可用');
  });
});
