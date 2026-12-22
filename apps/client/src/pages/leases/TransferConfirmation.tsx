import type { TransferSettlementQuoteDto } from '@rental-hub/api-client';
import { type TransferLeaseDto } from '@rental-hub/api-client';
import {
  PaymentMethodField,
  SettlementBreakdown,
} from '../../components/business';
import { DrawerFooter, Button } from '../../components/ui';
import { money } from '../../lib/money';
/** 核对同一份试算的收付金额与交接读数。 */
export function TransferConfirmation({
  review,
  input,
  allowed,
  idle,
  pending,
  reset,
}: {
  review: TransferSettlementQuoteDto;
  input: TransferLeaseDto;
  allowed: boolean;
  idle: boolean;
  pending: boolean;
  reset: () => void;
}) {
  const net = review.netAmount;
  return (
    <>
      <strong>
        转移押金 {money(review.carriedDepositAmount)} · 新月租{' '}
        {money(input.rentAmount)} · 到期 {input.newEndDate ?? '不定期'}
      </strong>
      <small>
        原房水电终读 {input.finalWaterReading} / {input.finalPowerReading} ·
        新房底数 {input.initialWaterReading} / {input.initialPowerReading}
      </small>
      <small>{input.inspectionNote}</small>
      <SettlementBreakdown
        title="核对换房结算"
        net={net}
        items={[
          {
            id: 'rent',
            name: '原租金调整',
            amount: review.rentAdjustmentAmount,
          },
          {
            id: 'deposit',
            name: '押金差额',
            amount: review.roomDepositDifference,
          },
          ...(review.depositOffsetAmount
            ? [
                {
                  id: 'offset',
                  name: '原房待收（押金抵扣）',
                  amount: review.depositOffsetAmount,
                },
              ]
            : []),
          { id: 'water', name: '原房水费', amount: review.waterAmount },
          { id: 'power', name: '原房电费', amount: review.powerAmount },
          {
            id: 'key',
            name: '退还钥匙押金',
            amount: -input.keyRefundAmount,
          },
          { id: 'first', name: '新房首期', amount: review.firstAmount ?? 0 },
          {
            id: 'fee',
            name: '换房费',
            amount: input.transferFeeAmount,
          },
        ]}
      />
      {net !== 0 && <PaymentMethodField />}
      <DrawerFooter>
        <Button type="submit" disabled={!allowed || !idle}>
          {allowed ? '确认换房并结算' : '缺少收付权限'}
        </Button>
        <Button
          appearance="link"
          type="button"
          disabled={pending}
          onClick={reset}
        >
          重新试算
        </Button>
      </DrawerFooter>
    </>
  );
}
