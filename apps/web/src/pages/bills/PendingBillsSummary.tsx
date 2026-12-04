import type { BillStatementDto } from '@rental-hub/api-client';
import { BillOutline } from 'antd-mobile-icons';
import { formatMoney } from '../../lib/format';

/** 汇总选定月份的全部账单，搜索和状态筛选只改变下方列表。 */
export default function PendingBillsSummary({
  month,
  bills,
}: {
  month: string;
  bills: BillStatementDto[];
}) {
  function sum(
    field: 'totalAmount' | 'collectibleAmount' | 'paidAmount' | 'refundAmount',
  ) {
    return formatMoney(
      bills.reduce((cents, bill) => cents + Math.round(bill[field] * 100), 0) /
        100,
    );
  }
  return (
    <section
      className="relative isolate overflow-hidden p-4 rounded-ui-summary [color:var(--adm-color-white)]
        [background:linear-gradient(120deg,color-mix(in_srgb,var(--adm-color-primary)_78%,black),var(--adm-color-primary))]
        shadow-ui-card tabular-nums [&::after]:content-[''] [&::after]:absolute [&::after]:[z-index:-1]
        [&::after]:right-[-62px] [&::after]:top-[-90px] [&::after]:w-57.5 [&::after]:h-57.5
        [&::after]:[border:26px_solid_color-mix(in_srgb,var(--adm-color-white)_7%,transparent)]
        [&::after]:rounded-[50%]
        [&::after]:[box-shadow:0_0_0_26px_color-mix(in_srgb,var(--adm-color-white)_4%,transparent)]
        [&_p]:[margin:14px_0_2px] [&_p]:font-semibold [&_span]:text-[12px] [&_dt]:text-[12px] [&_dl]:grid
        [&_dl]:grid-cols-3 [&_dl]:gap-2
        [&_dl]:[border-top:1px_solid_color-mix(in_srgb,var(--adm-color-white)_27%,transparent)] [&_dl]:pt-3
        [&_dl]:[margin:16px_0_0] [&_dd]:[margin:4px_0_0] [&_dd]:[font-weight:650]
        [&_dd]:[overflow-wrap:anywhere] max-lg:py-3 max-lg:px-4 max-lg:[&_p]:mt-2 max-lg:[&_dl]:mt-2
        max-lg:[&_dl]:pt-2"
      aria-label="月度应收概览"
    >
      <BillOutline
        className="absolute right-6 top-5 w-9.5 h-9.5 p-2 rounded-[12px]
          [background:color-mix(in_srgb,var(--adm-color-white)_14%,transparent)]"
        aria-hidden="true"
      />
      <div>{month.replace('-', ' 年 ')} 月应收</div>
      <p>
        本月待收{' '}
        <span>
          （{bills.filter((bill) => bill.collectibleAmount > 0).length}{' '}
          张待收账单）
        </span>
      </p>
      <strong className="text-ui-total leading-ui-display [letter-spacing:-0.035em]">
        {sum('collectibleAmount')}
      </strong>
      <dl>
        {(
          [
            ['账单票面', 'totalAmount'],
            ['已收金额', 'paidAmount'],
            ['待退款', 'refundAmount'],
          ] as const
        ).map(([label, field]) => (
          <div key={field}>
            <dt>{label}</dt>
            <dd>{sum(field)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
