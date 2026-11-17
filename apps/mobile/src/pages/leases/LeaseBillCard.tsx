import type { Bill } from '@rental-hub/api-client';
import BillCard from '../bills/BillCard';

/** 在租约和房间详情中显示应收账单卡片。 */
export default function LeaseBillCard({
  bill,
  onClick,
}: {
  bill: Bill;
  onClick: () => void;
}) {
  return <BillCard bill={bill} onClick={onClick} />;
}
