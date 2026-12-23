import type { CheckoutDetailDto } from '@rental-hub/api-client';
import { Flex } from '../../../components/ui';
import { money } from '../../../lib/money';
/** 结算详情与历史记录共用验收时的快照，不按当前租约重新计算。 */
export function CheckoutRecord({ record: c }: { record: CheckoutDetailDto }) {
  const s = c.settlement;
  return (
    <Flex direction="column" gap="sm">
      <strong>
        {c.terminateDate?.slice(0, 10)} · {c.inspectionNote}
      </strong>
      <span>
        水表 {c.finalWaterReading} · 电表 {c.finalPowerReading}
      </span>
      {s && (
        <>
          <span>
            租金调整 {money(s.rentAdjustmentAmount)} · 水电{' '}
            {money(s.utilityAmount)} · 定损 {money(s.damageAmount)}
          </span>
          {s.mergedBills.map((bill) => (
            <span key={bill.billId}>
              原待收 · {bill.name} · {bill.ref} · {money(bill.amount)}
            </span>
          ))}
          <span>
            可退押金 {money(s.depositReturnedAmount)} · 已抵扣{' '}
            {money(
              Math.max(
                0,
                s.depositReturnedAmount + Math.min(0, s.settlementNetAmount),
              ),
            )}
          </span>
          {c.extraFees?.map((fee, index) => (
            <span key={index}>
              {fee.name} {money(fee.amount)}
            </span>
          ))}
          <strong>结算净额 {money(s.settlementNetAmount)}</strong>
          {s.voidedAt && <span>已作废 · {s.voidReason}</span>}
        </>
      )}
    </Flex>
  );
}
