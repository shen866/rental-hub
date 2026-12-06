import type { LeaseDetailResponseDto } from '@rental-hub/api-client';
import { leaseContractFeeItems } from './lease-contract-fee-items';

/** 在租约工作台按分组展示费用，沿用该区域的紧凑行布局。 */
export default function LeaseContractFeeRows({
  lease,
  group,
  rowClassName = '',
}: {
  lease: LeaseDetailResponseDto;
  group: 'utilities' | 'periodic';
  rowClassName?: string;
}) {
  return (
    <>
      {leaseContractFeeItems(lease, group).map(({ id, label, value }) => (
        <div key={id} className={`${rowClassName} record-heading`}>
          <span>{label}</span>
          {value}
        </div>
      ))}
    </>
  );
}
