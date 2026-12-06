import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Checkout, CheckoutStatus } from './entities/checkout.entity';
import { CheckoutExtraFeeDto } from './dto/checkout-extra-fee.dto';
type InspectionInput = Pick<Checkout, 'inspectionNote' | 'damageDeduction'> &
  ({ leaseId: string } | { masterLeaseId: string }) &
  Partial<
    Pick<
      Checkout,
      | 'returnedKeyCount'
      | 'keyRefundAmount'
      | 'terminateDate'
      | 'terminationReason'
      | 'finalWaterReading'
      | 'finalPowerReading'
    >
  >;
/** 在结算事务内记录现场验收事实，保留逐项费用的原始顺序。 */
export async function recordInspection(
  manager: EntityManager,
  input: InspectionInput,
  extraFees?: CheckoutExtraFeeDto[],
) {
  const inspections = manager.getRepository(Checkout);
  const checkout = await inspections.save(
    inspections.create({ ...input, status: CheckoutStatus.INSPECTED }),
  );
  if (extraFees?.length)
    await manager.query(
      `INSERT INTO checkout_extra_fees ("checkoutId",position,name,amount,note)
        SELECT $1, position, fee->>'name', (fee->>'amount')::numeric, fee->>'note'
        FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY f(fee,position)`,
      [checkout.id, JSON.stringify(extraFees)],
    );
  return checkout;
}
export async function settleInspection(
  manager: EntityManager,
  id: string,
  conflictMessage: string,
) {
  const result = await manager
    .getRepository(Checkout)
    .update(
      { id, status: CheckoutStatus.INSPECTED },
      { status: CheckoutStatus.SETTLED },
    );
  if (!result.affected) throw new BadRequestException(conflictMessage);
}
export async function voidInspection(manager: EntityManager, id: string) {
  await manager
    .getRepository(Checkout)
    .update(id, { status: CheckoutStatus.VOID });
}
