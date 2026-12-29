import type { MonthlyJournalDto } from '@rental-hub/api-client';
import { metrics, matches, sum } from './journalMetrics';

function csvCell(value: string) {
  return (
    '"' +
    (/^[\s]*[=+@-]/.test(value) && !/^-[0-9]+(\.[0-9]+)?$/.test(value)
      ? "'"
      : '') +
    value.replaceAll('"', '""') +
    '"'
  );
}

/** 保留组合、单栋与筛选维度，原单标识只来自本次授权返回值。 */
function journalCsv(
  period: string,
  journals: MonthlyJournalDto[],
  category: string,
) {
  const table = [
    [
      '账期',
      '公寓',
      '公寓编号',
      '类别',
      '日期',
      '金额（元）',
      '来源单据',
      '流水编号',
      '房号或业务对象',
    ],
  ];
  for (const j of journals) {
    const prefix = [period, j.totals.apartmentName, j.totals.apartmentId];
    for (const [name, read] of Object.entries(metrics))
      table.push([
        ...prefix,
        '汇总 · ' + name,
        '',
        read(j.totals)?.toFixed(2) ?? '缺失',
        '',
        '',
        '',
      ]);
    for (const e of j.entries)
      if (matches(category, e.category))
        table.push([
          ...prefix,
          e.category,
          e.day,
          e.amount.toFixed(2),
          e.sourceId ?? '',
          e.transactionId ?? '',
          e.subject ?? '',
        ]);
  }
  for (const [name, read] of Object.entries(metrics))
    table.push([
      period,
      '所选合计',
      '',
      '汇总 · ' + name,
      '',
      sum(
        journals.map((j) => j.totals),
        read,
      )?.toFixed(2) ?? '缺失',
      '',
      '',
      '',
    ]);
  return '\uFEFF' + table.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
export function downloadJournal(
  period: string,
  journals: MonthlyJournalDto[],
  category: string,
) {
  const csv = journalCsv(period, journals, category);
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.download = '经营月报-' + period + '-' + (category || '全部') + '.csv';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
