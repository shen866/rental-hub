import type { BillStatementDto } from '@rental-hub/api-client';
import { formatDateTime } from '../../lib/format';
import { statementStatus } from './statement-status';

function csvCell(value: string | number) {
  if (typeof value === 'number') return value.toFixed(2);
  const text = /^[\s]*[=+@-]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

/** 下载当前筛选结果，每张账单一行，金额以元为单位。 */
export function exportStatements(month: string, bills: BillStatementDto[]) {
  const header = [
    '账单号',
    '租客',
    '公寓',
    '房间号',
    '状态',
    '出账时间',
    '应收截止日',
    '票面合计（元）',
    '已收金额（元）',
    '减免 / 抵扣（元）',
    '当前待收（元）',
    '待退款（元）',
  ];
  const rows = bills.map((bill) => {
    const lease = bill.fees[0]?.lease;
    return [
      bill.ref,
      lease?.tenant?.name ?? '',
      lease?.room?.apartment?.name ?? '',
      lease?.room?.roomNo ?? '',
      statementStatus(bill),
      formatDateTime(bill.issuedAt),
      bill.dueDate,
      bill.totalAmount,
      bill.paidAmount,
      bill.offsetAmount,
      bill.collectibleAmount,
      bill.refundAmount,
    ];
  });
  const csv = [header, ...rows]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `应收账单-${month}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
