/**
 * 指标展示：卡片数据（buildCards）与计算过程展开（buildDetail）。
 * 移植自 invest 小程序 utils/metrics.js，纯函数无 UI 依赖。
 * 金额单位：元；inputs 中的比率字段为百分数（如 8 表示 8%）。
 */
import {
  buildModel,
  monthlyPmt,
  npv,
  type InvestmentInputs,
  type InvestmentModel,
  type RepayMethod,
} from './calc';

/* ---------------- 展示格式 ---------------- */

export function isNil(v: unknown): v is null | undefined {
  return v === null || v === undefined || (typeof v === 'number' && isNaN(v));
}

export function fmtMoney(v: number | null | undefined): string {
  if (isNil(v)) return '—';
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs >= 10000) {
    const wan = abs / 10000;
    const s =
      wan >= 100
        ? String(Math.round(wan))
        : String(Math.round(wan * 100) / 100);
    return sign + s + ' 万';
  }
  return sign + String(Math.round(abs * 100) / 100) + ' 元';
}

export function fmtPct(v: number | null | undefined): string {
  if (isNil(v)) return '—';
  return Math.round(v * 100) / 100 + ' %';
}

export function fmtYear(v: number | null | undefined): string {
  if (isNil(v)) return '—';
  return Math.round(v * 10) / 10 + ' 年';
}

export function fmtDscr(v: number | null | undefined): string {
  if (isNil(v)) return v === null ? '∞' : '—';
  return String(Math.round(v * 100) / 100);
}

/** 千分位 + 固定两位小数 */
export function cell(v: number | null | undefined): string {
  if (typeof v !== 'number' || isNaN(v)) return '—';
  const sign = v < 0 ? '-' : '';
  const parts = Math.abs(v).toFixed(2).split('.');
  return sign + parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + parts[1];
}

export function yuan(v: number | null | undefined): string {
  return cell(v) + ' 元';
}

function round(v: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(v * f) / f;
}

/** 百分数值（90 -> "90 %"） */
function pctText(v: number): string {
  return round(v, 4) + ' %';
}

/** 小数值 -> 百分比文本（0.2337 -> "23.37 %"） */
function rateText(r: number): string {
  return Math.round(r * 10000) / 100 + ' %';
}

function powText(x: number, d = 4): string {
  return round(x, d).toFixed(d);
}

/* ---------------- 指标卡片 ---------------- */

export interface MetricCardData {
  key: MetricKey;
  name: string;
  value: string;
  highlight?: boolean;
  desc: string;
}

/**
 * 详情页指标卡片，卡片展示的唯一来源（计算过程 Drawer 也用它取指标名与数值）。
 */
export function buildCards(m: InvestmentModel): MetricCardData[] {
  const hasLoan = (m.inputs.loanAmount || 0) > 0;
  return [
    {
      key: 'irr',
      name: '内部收益率 IRR',
      value:
        m.irr === null
          ? '期内无法转正'
          : Math.round(m.irr * 10000) / 100 + ' %',
      highlight: true,
      desc:
        m.irr === null
          ? '持有期内累计现金流未转正'
          : '使 NPV 为零的折现率，越高越好',
    },
    {
      key: 'npv',
      name: '净现值 NPV',
      value: fmtMoney(m.npv),
      desc: '按折现率折算的净收益',
    },
    {
      key: 'nrv',
      name: '净变现值 NRV',
      value: fmtMoney(m.nrv),
      desc: '期末退出净回收（扣税费、贷款余额）',
    },
    {
      key: 'spb',
      name: '静态回收期',
      value: fmtYear(m.staticPayback),
      desc: '不考虑资金时间价值的回本年限',
    },
    {
      key: 'dpb',
      name: '动态回收期',
      value: fmtYear(m.dynamicPayback),
      desc: '按折现率折算后的回本年限',
    },
    {
      key: 'cap',
      name: '资本化率',
      value: fmtPct(m.capRate),
      desc: '首年 NOI ÷ 总投入',
    },
    {
      key: 'coc',
      name: '现金回报率 CoC',
      value: !hasLoan ? '—' : fmtPct(m.cashOnCash),
      desc: !hasLoan
        ? '无贷款，请参考 IRR / NPV'
        : '首年税前现金净流 ÷ 自有资金',
    },
    {
      key: 'dscr',
      name: '偿债备付率 DSCR',
      value: !hasLoan ? '—' : fmtDscr(m.dscr),
      desc: !hasLoan ? '无贷款' : '首年 NOI ÷ 当年还本付息，<1.2 偏紧',
    },
  ];
}

/* ---------------- 计算过程：公共片段 ---------------- */

export type MetricKey =
  'irr' | 'npv' | 'nrv' | 'spb' | 'dpb' | 'cap' | 'coc' | 'dscr';

interface LoanContext {
  amount: number;
  rate: number;
  years: number;
  method: RepayMethod;
}

interface DetailContext {
  model: InvestmentModel;
  inputs: InvestmentInputs;
  holdingYears: number;
  rentFreeMonths: number;
  monthFactor: number;
  rental: {
    roomCount: number;
    unitRent: number;
    occupancy: number;
    otherIncome: number;
    revenueGrowth: number;
    revenueGrowthStep: number;
    landlordRent: number;
    landlordGrowth: number;
    landlordGrowthStep: number;
    monthlyOpCost: number;
    opCostRate: number;
  };
  deposit: number;
  transferFee: number;
  renovationCost: number;
  otherCost: number;
  loanAmount: number;
  loan: LoanContext | null;
  hasLoan: boolean;
  exitPrice: number;
  exitCostRate: number;
  depositRefundable: boolean;
  discountPct: number;
  discountRate: number;
  cfs: number[];
  discounted: number[];
}

function buildContext(inputs: InvestmentInputs): DetailContext {
  const model = buildModel(inputs);
  const p = model.inputs;
  const holdingYears = Math.max(
    1,
    Math.min(30, Math.round(p.holdingYears || 5)),
  );
  const rentFreeMonths = Math.max(0, Math.min(11, p.rentFreeMonths || 0));
  const loanAmount = p.loanAmount || 0;
  const loan: LoanContext | null =
    loanAmount > 0
      ? {
          amount: loanAmount,
          rate: p.loanRate || 0,
          years: p.loanYears || 0,
          method: p.repayMethod === '先息后本' ? '先息后本' : '等额本息',
        }
      : null;
  return {
    model,
    inputs: p,
    holdingYears,
    rentFreeMonths,
    monthFactor: (12 - rentFreeMonths) / 12,
    rental: {
      roomCount: p.roomCount || 0,
      unitRent: p.unitRent || 0,
      occupancy: p.occupancy || 0,
      otherIncome: p.otherIncome || 0,
      revenueGrowth: p.revenueGrowth || 0,
      revenueGrowthStep: Math.max(1, Math.round(p.revenueGrowthStep) || 1),
      landlordRent: p.landlordRent || 0,
      landlordGrowth: p.landlordGrowth || 0,
      landlordGrowthStep: Math.max(1, Math.round(p.landlordGrowthStep) || 1),
      monthlyOpCost: p.monthlyOpCost || 0,
      opCostRate: p.opCostRate || 0,
    },
    deposit: p.deposit || 0,
    transferFee: p.transferFee || 0,
    renovationCost: p.renovationCost || 0,
    otherCost: p.otherCost || 0,
    loanAmount,
    loan,
    hasLoan: loanAmount > 0,
    exitPrice: p.exitPrice || 0,
    exitCostRate: p.exitCostRate || 0,
    depositRefundable: p.depositRefundable !== false,
    discountPct: p.discountRate || 0,
    discountRate: (p.discountRate || 0) / 100,
    cfs: model.netCashflows,
    discounted: model.discountedCashflows,
  };
}

interface Year1Numbers {
  monthlyFull: number;
  monthlyRented: number;
  monthlyTotal: number;
  revenue: number;
  landlord: number;
  opFixed: number;
  opVariable: number;
  opCost: number;
  noi: number;
}

/** 首年经营数据（首年递增系数恒为 1，只受免租期影响） */
function year1Numbers(ctx: DetailContext): Year1Numbers {
  const r = ctx.rental;
  const monthlyFull = r.roomCount * r.unitRent;
  const monthlyRented = (monthlyFull * r.occupancy) / 100;
  const monthlyTotal = monthlyRented + r.otherIncome;
  const revenue = monthlyTotal * 12 * ctx.monthFactor;
  const opFixed = r.monthlyOpCost * 12;
  const opVariable = (r.opCostRate / 100) * revenue;
  return {
    monthlyFull,
    monthlyRented,
    monthlyTotal,
    revenue,
    landlord: r.landlordRent * ctx.monthFactor,
    opFixed,
    opVariable,
    opCost: opFixed + opVariable,
    noi: revenue - r.landlordRent * ctx.monthFactor - opFixed - opVariable,
  };
}

interface DetailLine {
  label: string;
  value: string;
  strong?: boolean;
}

interface DetailSection {
  title: string;
  formula?: string;
  note?: string;
  lines?: DetailLine[];
  table?: {
    head: string[];
    rows: { cells: string[]; hl?: boolean }[];
    foot?: string[];
  };
}

function investSection(ctx: DetailContext): DetailSection {
  return {
    title: '总投入与自有资金',
    formula:
      '总投入 = 押金 + 承包/转让费 + 装修改造成本 + 其他前期费用；自有资金 = 总投入 − 贷款金额',
    lines: [
      { label: '租赁押金', value: yuan(ctx.deposit) },
      { label: '承包/转让费', value: yuan(ctx.transferFee) },
      { label: '装修改造成本', value: yuan(ctx.renovationCost) },
      { label: '其他前期费用', value: yuan(ctx.otherCost) },
      { label: '总投入', value: yuan(ctx.model.totalInvest), strong: true },
      { label: '贷款金额', value: yuan(ctx.loanAmount) },
      {
        label: '自有资金 = 总投入 − 贷款金额',
        value: yuan(ctx.model.equity),
        strong: true,
      },
    ],
  };
}

function revenueSection(ctx: DetailContext): DetailSection {
  const y = year1Numbers(ctx);
  const r = ctx.rental;
  return {
    title: '首年收入',
    formula:
      '首年收入 = (房间数 × 单间月租 × 出租率 + 其他月收入) × 12 × 免租期系数 × 递增系数',
    lines: [
      {
        label: '房间数 × 单间月租',
        value:
          r.roomCount +
          ' 间 × ' +
          yuan(r.unitRent) +
          ' = ' +
          yuan(y.monthlyFull),
      },
      {
        label: '出租率折减 × ' + pctText(r.occupancy),
        value:
          yuan(y.monthlyFull) +
          ' × ' +
          pctText(r.occupancy) +
          ' = ' +
          yuan(y.monthlyRented),
      },
      { label: '其他月收入', value: yuan(r.otherIncome) },
      { label: '月收入合计', value: yuan(y.monthlyTotal) },
      { label: '年化 × 12 个月', value: yuan(y.monthlyTotal * 12) },
      {
        label: '免租期系数 = (12 − ' + ctx.rentFreeMonths + ') ÷ 12',
        value: powText(ctx.monthFactor),
      },
      {
        label:
          '递增系数 = (1 + ' + pctText(r.revenueGrowth) + ')^0（首年不递增）',
        value: '1.0000',
      },
      { label: '首年收入', value: yuan(y.revenue), strong: true },
    ],
  };
}

function costSection(ctx: DetailContext): DetailSection {
  const y = year1Numbers(ctx);
  const r = ctx.rental;
  return {
    title: '首年成本与 NOI',
    formula: 'NOI = 收入 − 承包租金 − 运营费',
    lines: [
      {
        label: '承包租金 = 年付承包租金 × 免租期系数',
        value:
          yuan(r.landlordRent) +
          ' × ' +
          powText(ctx.monthFactor) +
          ' = ' +
          yuan(y.landlord),
      },
      {
        label: '固定运营成本 = 月固定成本 × 12',
        value: yuan(r.monthlyOpCost) + ' × 12 = ' + yuan(y.opFixed),
      },
      {
        label: '按收入计提 = 收入 × ' + pctText(r.opCostRate),
        value:
          yuan(y.revenue) +
          ' × ' +
          pctText(r.opCostRate) +
          ' = ' +
          yuan(y.opVariable),
      },
      { label: '运营费合计', value: yuan(y.opCost) },
      {
        label:
          'NOI = ' +
          cell(y.revenue) +
          ' − ' +
          cell(y.landlord) +
          ' − ' +
          cell(y.opCost),
        value: yuan(y.noi),
        strong: true,
      },
    ],
  };
}

/** 首年还本付息展开 */
function debtSections(ctx: DetailContext): DetailSection[] {
  const loan = ctx.loan;
  const ds = ctx.model.year1.debtService;
  if (!loan) {
    return [
      {
        title: '首年还本付息',
        lines: [
          { label: '贷款金额', value: yuan(0) + '（无贷款）' },
          { label: '首年还本付息', value: yuan(0) },
        ],
      },
    ];
  }
  if (loan.method === '先息后本') {
    const interest = (loan.amount * loan.rate) / 100;
    return [
      {
        title: '首年还本付息（先息后本）',
        formula: '当年利息 = 本金 × 年利率；到期年额外归还全部本金',
        lines: [
          { label: '贷款本金', value: yuan(loan.amount) },
          { label: '年利率', value: pctText(loan.rate) },
          { label: '贷款期限', value: loan.years + ' 年' },
          {
            label: '首年利息 = 本金 × 年利率',
            value:
              yuan(loan.amount) +
              ' × ' +
              pctText(loan.rate) +
              ' = ' +
              yuan(interest),
          },
          { label: '首年还本付息', value: yuan(ds), strong: true },
        ],
        note:
          loan.years > 1
            ? '先息后本在前 ' +
              (loan.years - 1) +
              ' 年只付息，第 ' +
              loan.years +
              ' 年末一次性归还本金。'
            : '先息后本在第 1 年末一次性还本付息。',
      },
    ];
  }
  const i = loan.rate / 1200;
  const n = loan.years * 12;
  const pmt = monthlyPmt(loan.amount, loan.rate, loan.years);
  return [
    {
      title: '首年还本付息（等额本息）',
      formula: '月供 m = P × i × (1+i)^n ÷ ((1+i)^n − 1)；年还本付息 = m × 12',
      lines: [
        { label: '贷款本金 P', value: yuan(loan.amount) },
        { label: '年利率', value: pctText(loan.rate) },
        { label: '月利率 i = 年利率 ÷ 12', value: powText(i * 100, 6) + ' %' },
        { label: '期限 n = ' + loan.years + ' 年 × 12', value: n + ' 期' },
        { label: '(1+i)^n', value: powText(Math.pow(1 + i, n), 6) },
        { label: '月供 m', value: yuan(pmt) },
        {
          label: '首年还本付息 = m × 12',
          value: yuan(pmt) + ' × 12 = ' + yuan(ds),
          strong: true,
        },
      ],
    },
  ];
}

/* ---------------- 计算过程：各指标 ---------------- */

function irrSections(ctx: DetailContext): {
  formula: string;
  sections: DetailSection[];
} {
  const model = ctx.model;
  const cfs = ctx.cfs;
  const sections: DetailSection[] = [];

  sections.push({
    title: '求解目标与参数',
    formula: 'NPV(r) = CF0 + CF1 ÷ (1+r) + … + CFn ÷ (1+r)^n = 0，求 r',
    lines: [
      { label: '初始投入 CF0', value: yuan(cfs[0]) },
      { label: '持有期', value: ctx.holdingYears + ' 年' },
      { label: '求根区间', value: '−99 % ~ 1000 %，先按 1 % 步长扫描变号区间' },
      {
        label: '迭代方式',
        value: '变号区间内二分逼近，区间宽度 < 1e-7 或 |NPV| < 1e-10 停止',
      },
    ],
    note: 'IRR 是使项目净现值恰好为 0 的折现率，可看作该项目能承受的资金成本上限。',
  });

  const rows: { cells: string[] }[] = [];
  let cum = 0;
  for (let t = 0; t < cfs.length; t++) {
    cum += cfs[t];
    rows.push({ cells: [String(t), cell(cfs[t]), cell(cum)] });
  }
  sections.push({
    title: '现金流序列',
    table: {
      head: ['年份 t', '净现金流 CFt（元）', '累计净现金流（元）'],
      rows,
    },
    note: 'CF0 为期初自有资金投入（−自有资金），CFt（t ≥ 1）取自「年度现金流明细」的净现金流。',
  });

  if (model.irr === null) {
    sections.push({
      title: '求解结果',
      lines: [
        {
          label: '变号区间',
          value: '在 −99 % ~ 1000 % 内未找到（各折现率下 NPV 同号）',
        },
        { label: '内部收益率 IRR', value: '持有期内不存在', strong: true },
      ],
      note: 'CF0 为负且持有期内累计净现金流始终未转正，任何折现率都无法使 NPV 归零。建议改看 NPV、净变现值与静态回收期。',
    });
    return { formula: 'NPV(r) = Σ CFt ÷ (1+r)^t = 0', sections };
  }

  const irrValue = model.irr;
  const lo = Math.floor(irrValue * 100) / 100;
  const hi = round(lo + 0.01, 6);
  const trialRates = [
    { r: 0, label: '0 %（不折现）' },
    { r: lo, label: pctText(lo * 100) },
    { r: hi, label: pctText(hi * 100) },
    { r: irrValue, label: rateText(irrValue) + '（IRR）' },
    { r: ctx.discountRate, label: pctText(ctx.discountPct) + '（项目折现率）' },
  ];
  const seen: Record<string, boolean> = {};
  const trialRows: { cells: string[]; hl: boolean }[] = [];
  for (const item of trialRates) {
    const dedupe = String(Math.round(item.r * 1e6));
    if (seen[dedupe]) continue;
    seen[dedupe] = true;
    trialRows.push({
      cells: [item.label, cell(npv(item.r, cfs))],
      hl: Math.round(item.r * 1e6) === Math.round(irrValue * 1e6),
    });
  }

  const npvLo = npv(lo, cfs);
  const npvHi = npv(hi, cfs);
  const npvAtDiscount = npv(ctx.discountRate, cfs);
  sections.push({
    title: 'NPV 试探与收敛',
    formula: 'NPV(r) = Σ CFt ÷ (1+r)^t',
    table: { head: ['折现率 r', 'NPV(r)（元）'], rows: trialRows },
    lines: [
      {
        label:
          '变号区间 [' + pctText(lo * 100) + ', ' + pctText(hi * 100) + ']',
        value: cell(npvLo) + ' 元 → ' + cell(npvHi) + ' 元，两端异号',
      },
      {
        label: '区间内二分迭代',
        value: '逐步折半收缩，收敛到 NPV ≈ 0 的折现率',
      },
    ],
  });

  sections.push({
    title: '结果',
    lines: [
      { label: '内部收益率 IRR', value: rateText(irrValue), strong: true },
      { label: '项目折现率', value: pctText(ctx.discountPct) },
      { label: '该折现率下的 NPV', value: yuan(npvAtDiscount) },
    ],
    note:
      'IRR ' +
      rateText(irrValue) +
      ' 比项目折现率 ' +
      pctText(ctx.discountPct) +
      (irrValue > ctx.discountRate ? ' 更高' : ' 更低') +
      '，对应 NPV ' +
      yuan(npvAtDiscount) +
      '。',
  });

  return { formula: 'NPV(r) = Σ CFt ÷ (1+r)^t = 0', sections };
}

function npvSections(ctx: DetailContext): {
  formula: string;
  sections: DetailSection[];
} {
  const r = ctx.discountRate;
  const cfs = ctx.cfs;
  const rows: { cells: string[] }[] = [];
  let sum = 0;
  for (let t = 0; t < cfs.length; t++) {
    const factor = Math.pow(1 + r, t);
    const discounted = cfs[t] / factor;
    sum += discounted;
    rows.push({
      cells: [String(t), cell(cfs[t]), powText(factor), cell(discounted)],
    });
  }
  return {
    formula: 'NPV = Σ CFt ÷ (1 + r)^t',
    sections: [
      {
        title: '公式与参数',
        formula: 'NPV = CF0 + CF1 ÷ (1+r) + … + CFn ÷ (1+r)^n',
        lines: [
          { label: '折现率 r（来自输入）', value: pctText(ctx.discountPct) },
          { label: '初始投入 CF0', value: yuan(cfs[0]) },
          { label: '持有期', value: ctx.holdingYears + ' 年' },
        ],
      },
      {
        title: '逐年折现',
        table: {
          head: ['年份 t', '净现金流（元）', '(1+r)^t', '折现值（元）'],
          rows,
          foot: ['合计', '—', '—', cell(sum)],
        },
        note: 't = 0 为期初投入，不折现。',
      },
      {
        title: '结果',
        lines: [
          { label: '折现值合计 = NPV', value: yuan(sum), strong: true },
          { label: '四舍五入到分后', value: fmtMoney(ctx.model.npv) },
        ],
        note:
          'NPV > 0 表示按 ' +
          pctText(ctx.discountPct) +
          ' 折现后仍有超额收益；NPV < 0 表示未达到该收益要求。',
      },
    ],
  };
}

function nrvSections(ctx: DetailContext): {
  formula: string;
  sections: DetailSection[];
} {
  const tax = (ctx.exitPrice * ctx.exitCostRate) / 100;
  const netSale = ctx.exitPrice - tax;
  const depositBack = ctx.depositRefundable ? ctx.deposit : 0;
  const months = Math.min(
    ctx.holdingYears * 12,
    ctx.loan ? ctx.loan.years * 12 : 0,
  );
  const balance = ctx.model.balanceRemaining;
  const loanLines: DetailLine[] = [];

  if (!ctx.hasLoan || !ctx.loan) {
    loanLines.push({ label: '贷款金额', value: yuan(0) + '（无贷款）' });
    loanLines.push({ label: '退出时剩余本金', value: yuan(0) });
  } else if (ctx.loan.method === '先息后本') {
    loanLines.push({ label: '还款方式', value: '先息后本' });
    loanLines.push({
      label: '贷款本金 / 年利率',
      value: yuan(ctx.loan.amount) + ' / ' + pctText(ctx.loan.rate),
    });
    loanLines.push({
      label: '贷款期限',
      value: ctx.loan.years + ' 年（' + ctx.loan.years * 12 + ' 期）',
    });
    loanLines.push({
      label: '已还期数 = min(' + ctx.holdingYears + ' 年 × 12, 期限)',
      value: months + ' 个月',
    });
    loanLines.push({
      label: '退出时剩余本金',
      value: yuan(balance),
      strong: true,
    });
  } else {
    const i = ctx.loan.rate / 1200;
    const n = ctx.loan.years * 12;
    const pmt = monthlyPmt(ctx.loan.amount, ctx.loan.rate, ctx.loan.years);
    const powK = Math.pow(1 + i, months);
    loanLines.push({ label: '还款方式', value: '等额本息' });
    loanLines.push({ label: '贷款本金 P', value: yuan(ctx.loan.amount) });
    loanLines.push({
      label: '月利率 i = 年利率 ÷ 12',
      value: powText(i * 100, 6) + ' %',
    });
    loanLines.push({ label: '期限 n', value: n + ' 期' });
    loanLines.push({
      label: '月供 m = P × i × (1+i)^n ÷ ((1+i)^n − 1)',
      value: yuan(pmt),
    });
    loanLines.push({
      label: '已还期数 k = min(持有年数 × 12, n)',
      value: months + ' 期',
    });
    loanLines.push({ label: '(1+i)^k', value: powText(powK, 6) });
    loanLines.push({
      label: '剩余本金 B(k) = P × (1+i)^k − m × ((1+i)^k − 1) ÷ i',
      value: yuan(balance),
      strong: true,
    });
  }

  const nrv = netSale - balance + depositBack;
  return {
    formula: 'NRV = 变现收入 × (1 − 税费率) − 退出时剩余本金 + 押金退还',
    sections: [
      {
        title: '期末变现',
        formula: '变现净收入 = 变现收入 × (1 − 变现税费率)',
        lines: [
          { label: '期末变现收入', value: yuan(ctx.exitPrice) },
          { label: '变现税费率', value: pctText(ctx.exitCostRate) },
          {
            label: '变现税费',
            value:
              yuan(ctx.exitPrice) +
              ' × ' +
              pctText(ctx.exitCostRate) +
              ' = ' +
              yuan(tax),
          },
          { label: '变现净收入', value: yuan(netSale), strong: true },
        ],
      },
      {
        title: '退出时贷款余额',
        formula:
          ctx.hasLoan && ctx.loan?.method === '等额本息'
            ? 'B(k) = P × (1+i)^k − m × ((1+i)^k − 1) ÷ i'
            : '',
        lines: loanLines,
        note:
          ctx.hasLoan && ctx.loan?.method === '先息后本'
            ? months >= ctx.loan.years * 12
              ? '持有期末贷款已到期，本金已全部归还。'
              : '持有期末贷款未到期，剩余本金须一次性偿还。'
            : '',
      },
      {
        title: '押金退还',
        lines: [
          { label: '租赁押金', value: yuan(ctx.deposit) },
          {
            label: '是否可退',
            value: ctx.depositRefundable ? '可退（计入期末回收）' : '不可退',
          },
          { label: '退还金额', value: yuan(depositBack) },
        ],
      },
      {
        title: '结果',
        lines: [
          { label: '净变现值 NRV', value: yuan(nrv), strong: true },
          { label: '卡片显示', value: fmtMoney(ctx.model.nrv) },
        ],
        note: 'NRV 计入持有期最后一年的净现金流，是退出当年的现金回收净额。',
      },
    ],
  };
}

function paybackSections(
  ctx: DetailContext,
  dynamic: boolean,
): { formula: string; sections: DetailSection[] } {
  const r = ctx.discountRate;
  const raw = ctx.cfs;
  const flows = dynamic ? ctx.discounted : ctx.cfs;
  const rows: { cells: string[]; hl?: boolean }[] = [];
  let cum = flows[0];
  rows.push({
    cells: dynamic
      ? ['0', cell(raw[0]), powText(1), cell(flows[0]), cell(cum)]
      : ['0', cell(raw[0]), cell(cum)],
    hl: cum >= 0,
  });
  let hit = -1;
  let prevCum = 0;
  for (let y = 1; y < flows.length; y++) {
    const prev = cum;
    cum += flows[y];
    if (hit < 0 && cum >= 0) {
      hit = y;
      prevCum = prev;
    }
    rows.push({
      cells: dynamic
        ? [
            String(y),
            cell(raw[y]),
            powText(Math.pow(1 + r, y)),
            cell(flows[y]),
            cell(cum),
          ]
        : [String(y), cell(raw[y]), cell(cum)],
      hl: hit === y,
    });
  }

  const head = dynamic
    ? [
        '年份 t',
        '净现金流（元）',
        '(1+r)^t',
        '折现值（元）',
        '累计折现值（元）',
      ]
    : ['年份 t', '净现金流（元）', '累计净现金流（元）'];
  const value = dynamic ? ctx.model.dynamicPayback : ctx.model.staticPayback;

  const sections: DetailSection[] = [
    {
      title: '公式与参数',
      formula: dynamic
        ? '折现值 CFt ÷ (1+r)^t，累计折现值首次 ≥ 0 的年份（线性插值）'
        : '净现金流累计首次 ≥ 0 的年份（线性插值）',
      lines: dynamic
        ? [
            { label: '折现率 r', value: pctText(ctx.discountPct) },
            { label: '初始投入 CF0', value: yuan(flows[0]) },
            { label: '持有期', value: ctx.holdingYears + ' 年' },
          ]
        : [
            { label: '初始投入 CF0', value: yuan(flows[0]) },
            { label: '持有期', value: ctx.holdingYears + ' 年' },
          ],
    },
    {
      title: dynamic ? '逐年折现与累计' : '逐年累计',
      table: { head, rows },
      note: '高亮行为累计值首次转正的年份。',
    },
  ];

  if (hit < 0 || value === null) {
    sections.push({
      title: '结果',
      lines: [
        {
          label: dynamic ? '累计折现值' : '累计净现金流',
          value: '持有期 ' + ctx.holdingYears + ' 年内始终为负',
        },
        { label: '回收期', value: '期内未回收', strong: true },
      ],
      note: '延长持有期或提高收入、降低前期投入，都可能让累计值转正。',
    });
    return {
      formula: dynamic ? 'Σ CFt ÷ (1+r)^t ≥ 0' : 'Σ CFt ≥ 0',
      sections,
    };
  }

  const resultLines: DetailLine[] = [
    {
      label: '第 ' + (hit - 1) + ' 年末累计' + (dynamic ? '折现值' : ''),
      value: yuan(prevCum),
    },
    {
      label: '第 ' + hit + ' 年' + (dynamic ? '折现' : '') + '净现金流',
      value: yuan(flows[hit]),
    },
  ];
  if (flows[hit] > 0) {
    resultLines.push({
      label:
        '回收期 = (' +
        hit +
        ' − 1) + |' +
        cell(prevCum) +
        '| ÷ ' +
        cell(flows[hit]),
      value: fmtYear(hit - 1 + Math.abs(prevCum) / flows[hit]),
      strong: true,
    });
  } else {
    resultLines.push({ label: '回收期', value: fmtYear(hit), strong: true });
  }
  sections.push({
    title: '结果',
    lines: resultLines,
    note: dynamic
      ? '动态回收期按 ' +
        pctText(ctx.discountPct) +
        ' 折现，比静态回收期更严格。'
      : '静态回收期不考虑资金时间价值，可作为快速判断。',
  });
  return { formula: dynamic ? 'Σ CFt ÷ (1+r)^t ≥ 0' : 'Σ CFt ≥ 0', sections };
}

function capSections(ctx: DetailContext): {
  formula: string;
  sections: DetailSection[];
} {
  const capRate = ctx.model.capRate;
  return {
    formula: '资本化率 = 首年 NOI ÷ 总投入 × 100%',
    sections: [
      investSection(ctx),
      revenueSection(ctx),
      costSection(ctx),
      {
        title: '资本化率',
        formula: '资本化率 = 首年 NOI ÷ 总投入',
        lines: [
          { label: '首年 NOI', value: yuan(ctx.model.year1.noi) },
          { label: '总投入', value: yuan(ctx.model.totalInvest) },
          {
            label:
              '资本化率 = ' +
              cell(ctx.model.year1.noi) +
              ' ÷ ' +
              cell(ctx.model.totalInvest),
            value: fmtPct(capRate),
            strong: true,
          },
        ],
        note: '资本化率只看首年经营收益相对总投入的水平，不含融资与退出影响。',
      },
    ],
  };
}

function cocSections(ctx: DetailContext): {
  formula: string;
  sections: DetailSection[];
} {
  const noi1 = ctx.model.year1.noi;
  const ds1 = ctx.model.year1.debtService;
  const cashFlow = noi1 - ds1;

  if (!ctx.hasLoan) {
    return {
      formula: 'CoC = 首年税前现金净流 ÷ 自有资金',
      sections: [
        investSection(ctx),
        revenueSection(ctx),
        costSection(ctx),
        {
          title: '结果',
          lines: [
            { label: '贷款金额', value: yuan(0) + '（无贷款）' },
            { label: '现金回报率 CoC', value: '不适用', strong: true },
          ],
          note: '没有贷款时首年现金净流与 NOI 相同，该指标退化为资本化率，请参考 IRR / NPV / 资本化率。',
        },
      ],
    };
  }

  return {
    formula: 'CoC = (首年 NOI − 首年还本付息) ÷ 自有资金 × 100%',
    sections: [
      investSection(ctx),
      revenueSection(ctx),
      costSection(ctx),
      debtSections(ctx)[0],
      {
        title: '首年税前现金净流',
        formula: '现金净流 = 首年 NOI − 首年还本付息',
        lines: [
          { label: '首年 NOI', value: yuan(noi1) },
          { label: '首年还本付息', value: yuan(ds1) },
          {
            label: '现金净流 = ' + cell(noi1) + ' − ' + cell(ds1),
            value: yuan(cashFlow),
            strong: true,
          },
        ],
      },
      {
        title: '现金回报率',
        formula: 'CoC = 现金净流 ÷ 自有资金',
        lines: [
          { label: '自有资金', value: yuan(ctx.model.equity) },
          {
            label: 'CoC = ' + cell(cashFlow) + ' ÷ ' + cell(ctx.model.equity),
            value: fmtPct(ctx.model.cashOnCash),
            strong: true,
          },
        ],
        note: '分母是自有资金（总投入 − 贷款），衡量首年现金层面的回报率。',
      },
    ],
  };
}

function dscrSections(ctx: DetailContext): {
  formula: string;
  sections: DetailSection[];
} {
  const y = year1Numbers(ctx);
  const noi1 = ctx.model.year1.noi;
  const ds1 = ctx.model.year1.debtService;

  if (!ctx.hasLoan) {
    return {
      formula: 'DSCR = 首年 NOI ÷ 当年还本付息',
      sections: [
        revenueSection(ctx),
        costSection(ctx),
        {
          title: '结果',
          lines: [
            { label: '贷款金额', value: yuan(0) + '（无贷款）' },
            { label: '偿债备付率 DSCR', value: '不适用', strong: true },
          ],
          note: '没有还本付息时该指标无意义，请参考 IRR / NPV / 资本化率。',
        },
      ],
    };
  }

  const sections: DetailSection[] = [
    {
      title: '首年 NOI',
      formula: 'NOI = 收入 − 承包租金 − 运营费',
      lines: [
        { label: '首年收入', value: yuan(y.revenue) },
        { label: '承包租金', value: yuan(y.landlord) },
        { label: '运营费', value: yuan(y.opCost) },
        { label: '首年 NOI', value: yuan(noi1), strong: true },
      ],
    },
    debtSections(ctx)[0],
  ];

  const resultLines: DetailLine[] = [
    { label: '首年 NOI', value: yuan(noi1) },
    { label: '首年还本付息', value: yuan(ds1) },
  ];
  if (ds1 > 0) {
    resultLines.push({
      label: 'DSCR = ' + cell(noi1) + ' ÷ ' + cell(ds1),
      value: fmtDscr(ctx.model.dscr),
      strong: true,
    });
  } else {
    resultLines.push({
      label: 'DSCR = ' + cell(noi1) + ' ÷ 0.00（当年无需还本付息）',
      value: '∞',
      strong: true,
    });
  }
  sections.push({
    title: '结果',
    lines: resultLines,
    note: 'DSCR ≥ 1 表示当年经营现金流足以覆盖还本付息；银行通常要求 ≥ 1.2。',
  });
  return { formula: 'DSCR = 首年 NOI ÷ 当年还本付息', sections };
}

const BUILDERS: Record<
  MetricKey,
  (ctx: DetailContext) => { formula: string; sections: DetailSection[] }
> = {
  irr: irrSections,
  npv: npvSections,
  nrv: nrvSections,
  spb: (ctx) => paybackSections(ctx, false),
  dpb: (ctx) => paybackSections(ctx, true),
  cap: capSections,
  coc: cocSections,
  dscr: dscrSections,
};

export interface MetricDetail {
  key: MetricKey;
  name: string;
  value: string;
  desc: string;
  muted: boolean;
  formula: string;
  sections: DetailSection[];
}

/** 单个指标的计算过程 */
export function buildDetail(
  key: MetricKey,
  inputs: InvestmentInputs,
): MetricDetail | null {
  const builder = BUILDERS[key];
  if (!builder) return null;
  const ctx = buildContext(inputs);
  const cards = buildCards(ctx.model);
  const card = cards.find((c) => c.key === key);
  if (!card) return null;
  const body = builder(ctx);
  return {
    key,
    name: card.name,
    value: card.value,
    desc: card.desc,
    muted: card.value === '—',
    formula: body.formula || '',
    sections: body.sections,
  };
}
