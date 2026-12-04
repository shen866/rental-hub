import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { formatMoney } from '../../../lib/format';

/** 两个租约页签使用相同的合同金额、费用快照名称与计价单位。 */
export default function LeaseContractFeeRows({
  lease,
  group,
  rowClassName = '',
}: {
  lease: LeaseDetailResponseDto;
  group?: 'utilities' | 'periodic';
  rowClassName?: string;
}) {
  const contractFees = [
    {
      key: 'rent',
      group: 'periodic',
      name: '每期租金',
      amount: lease.rentAmount,
      unit: '期',
    },
    {
      key: 'water',
      group: 'utilities',
      name: group === 'utilities' ? '水费' : '水费单价',
      amount: lease.waterUnitPrice,
      unit: '吨',
    },
    {
      key: 'power',
      group: 'utilities',
      name: group === 'utilities' ? '电费' : '电费单价',
      amount: lease.powerUnitPrice,
      unit: '度',
    },
    ...lease.fees.map((fee) => ({
      key: fee.id,
      group: 'periodic',
      name: fee.name,
      amount: fee.amount,
      unit: '期',
    })),
  ];
  const rows = group
    ? contractFees.filter((fee) => fee.group === group)
    : contractFees;
  return (
    <>
      {rows.map((fee) => (
        <div
          key={fee.key}
          className={`${rowClassName} flex items-start justify-between gap-3 [&>:first-child]:min-w-0`}
        >
          <span>{fee.name}</span>
          <strong className="shrink-0 font-semibold whitespace-nowrap">
            <span
              className={
                fee.group === 'utilities'
                  ? 'text-status-success'
                  : 'text-brand-ink'
              }
            >
              {formatMoney(fee.amount)}
            </span>{' '}
            / {fee.unit}
          </strong>
        </div>
      ))}
    </>
  );
}
