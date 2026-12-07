import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { formatMoney } from '../../../lib/format';

type FeeGroup = 'utilities' | 'periodic';

/** 为合同详情和租约工作台生成同一组费用名称、金额和计价单位。 */
export function leaseContractFeeItems(
  lease: LeaseDetailResponseDto,
  group?: FeeGroup,
) {
  const contractFees = [
    {
      id: 'rent',
      group: 'periodic',
      name: '每期租金',
      amount: lease.rentAmount,
      unit: '期',
    },
    {
      id: 'water',
      group: 'utilities',
      name: group === 'utilities' ? '水费' : '水费单价',
      amount: lease.waterUnitPrice,
      unit: '吨',
    },
    {
      id: 'power',
      group: 'utilities',
      name: group === 'utilities' ? '电费' : '电费单价',
      amount: lease.powerUnitPrice,
      unit: '度',
    },
    ...(lease.effectiveFees ?? lease.fees).map((fee) => ({
      id: fee.name,
      group: 'periodic',
      name: fee.name,
      amount: fee.amount,
      unit: '期',
    })),
  ];
  const rows = group
    ? contractFees.filter((fee) => fee.group === group)
    : contractFees;
  return rows.map((fee) => ({
    id: fee.id,
    label: fee.name,
    value: (
      <strong className="shrink-0 font-semibold whitespace-nowrap">
        <span
          className={
            fee.group === 'utilities' ? 'text-status-success' : 'text-brand-ink'
          }
        >
          {formatMoney(fee.amount)}
        </span>{' '}
        / {fee.unit}
      </strong>
    ),
  }));
}
