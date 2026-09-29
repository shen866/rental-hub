import {
  buildCards,
  buildDetail,
  fmtDscr,
  fmtMoney,
  fmtPct,
  fmtYear,
} from './metrics';
import { buildModel } from './calc';
import { DEFAULT_INPUTS } from './defaults';

describe('格式化', () => {
  it('fmtMoney 大额转万、小额留元', () => {
    expect(fmtMoney(420000)).toBe('42 万');
    expect(fmtMoney(123456789)).toBe('12346 万');
    expect(fmtMoney(9999)).toBe('9999 元');
    expect(fmtMoney(null)).toBe('—');
  });

  it('fmtPct / fmtYear / fmtDscr 缺省显示', () => {
    expect(fmtPct(12.345)).toBe('12.35 %');
    expect(fmtYear(1.6667)).toBe('1.7 年');
    expect(fmtDscr(null)).toBe('∞');
    expect(fmtDscr(undefined)).toBe('—');
  });
});

describe('buildCards', () => {
  it('无贷款时 CoC 与 DSCR 卡片显示占位符', () => {
    const cards = buildCards(buildModel(DEFAULT_INPUTS));
    expect(cards).toHaveLength(8);
    const coc = cards.find((c) => c.key === 'coc');
    const dscr = cards.find((c) => c.key === 'dscr');
    expect(coc?.value).toBe('—');
    expect(dscr?.value).toBe('—');
    const irr = cards.find((c) => c.key === 'irr');
    expect(irr?.value).toBe('-15.36 %');
    expect(irr?.highlight).toBe(true);
  });

  it('有贷款时 CoC 与 DSCR 展示数值', () => {
    const cards = buildCards(
      buildModel({
        ...DEFAULT_INPUTS,
        loanAmount: 200000,
        loanRate: 4.9,
        loanYears: 5,
      }),
    );
    expect(cards.find((c) => c.key === 'coc')?.value).not.toBe('—');
    expect(cards.find((c) => c.key === 'dscr')?.value).not.toBe('—');
  });
});

describe('buildDetail', () => {
  it('返回每个指标的计算过程分节', () => {
    const inputs = {
      ...DEFAULT_INPUTS,
      loanAmount: 200000,
      loanRate: 4.9,
      loanYears: 5,
    };
    for (const key of [
      'irr',
      'npv',
      'nrv',
      'spb',
      'dpb',
      'cap',
      'coc',
      'dscr',
    ] as const) {
      const detail = buildDetail(key, inputs);
      expect(detail).not.toBeNull();
      expect(detail?.name).toBeTruthy();
      expect(detail?.sections.length).toBeGreaterThan(0);
    }
  });

  it('IRR 无法转正时给出求解结果说明', () => {
    // 承包租金高于收入：每年净现金流为负，持有期内不存在 IRR
    const lossInputs = { ...DEFAULT_INPUTS, landlordRent: 600000 };
    const detail = buildDetail('irr', lossInputs);
    expect(detail?.formula).toContain('Σ CFt');
    const titles = detail?.sections.map((s) => s.title) ?? [];
    expect(titles).toContain('现金流序列');
    expect(titles).toContain('求解结果');
  });

  it('NPV 计算过程包含逐年折现表与合计', () => {
    const detail = buildDetail('npv', DEFAULT_INPUTS);
    const table = detail?.sections.find((s) => s.title === '逐年折现')?.table;
    expect(table?.head).toEqual([
      '年份 t',
      '净现金流（元）',
      '(1+r)^t',
      '折现值（元）',
    ]);
    expect(table?.rows).toHaveLength(6);
    expect(table?.foot?.[3]).toBeDefined();
  });

  it('无贷款时 CoC 过程给出不适用说明', () => {
    const detail = buildDetail('coc', DEFAULT_INPUTS);
    const result = detail?.sections.find((s) => s.title === '结果');
    expect(result?.lines?.some((l) => l.value === '不适用')).toBe(true);
  });

  it('未知指标 key 返回 null', () => {
    expect(buildDetail('unknown' as never, DEFAULT_INPUTS)).toBeNull();
  });
});
