import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import recordStyles from '../../styles/record.module.css';

/** 两个租约页签使用相同的合同金额、费用快照名称与计价单位。 */
export default function LeaseContractFeeRows({
  lease,
  rowClassName = recordStyles.recordRow,
}: {
  lease: LeaseDetailResponseDto;
  rowClassName?: string;
}) {
  const contractFees = [
    { key: 'rent', name: '每期租金', amount: lease.rentAmount, unit: '期' },
    {
      key: 'water',
      name: '水费单价',
      amount: lease.waterUnitPrice,
      unit: '吨',
    },
    {
      key: 'power',
      name: '电费单价',
      amount: lease.powerUnitPrice,
      unit: '度',
    },
    ...lease.fees.map((fee) => ({
      key: fee.id,
      name: fee.name,
      amount: fee.amount,
      unit: '期',
    })),
  ];
  return (
    <>
      {contractFees.map((fee) => (
        <div
          key={fee.key}
          className={`${rowClassName} ${recordStyles.recordRowMain}`}
        >
          <span>{fee.name}</span>
          <strong className={recordStyles.recordRowAmount}>
            {formatMoney(fee.amount)} / {fee.unit}
          </strong>
        </div>
      ))}
    </>
  );
}
