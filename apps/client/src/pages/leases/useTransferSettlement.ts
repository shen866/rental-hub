import { paymentMethod } from '../../components/business/payment';
import { read } from '@rental-hub/frontend/read';
import type { TransferHandoverDto } from '@rental-hub/api-client';
import {
  leaseTransferControllerPreview,
  type LeaseDetailResponseDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { useSuccess } from '@rental-hub/ui';
/** 试算快照和最终收付使用同一组交接数据。 */
export function useTransferSettlement(
  lease: LeaseDetailResponseDto,
  apartmentId: string,
  balance: TransferHandoverDto | undefined,
  offset: boolean,
  route: string,
  done: () => Promise<void>,
) {
  const { scope, can } = useScope();
  const { id, plannedTransferRoomId: targetRoomId } = lease;
  const original = lease.transferDefaults ?? lease;
  const fees = original.effectiveFees ?? original.fees;
  const quote = useMutation({
    mutationFn: async (form: FormData) => {
      const number = (key: string) => Number(form.get(key));
      const terms = {
        handoverDate: balance.handoverDate,
        depositOffsetAmount: offset ? balance.unpaidAmount : 0,
        keyRefundAmount: number('keyRefund'),
        finalWaterReading: number('finalWater'),
        finalPowerReading: number('finalPower'),
        rentAmount: number('nextRent'),
        fees: fees.flatMap(({ name }, index) => {
          const amount = number('fee' + index);
          return amount > 0 ? [{ name, amount }] : [];
        }),
        roomDepositAmount: number('nextDeposit'),
        transferFeeAmount: number('transferFee'),
        newEndDate: read(form, 'nextEnd') || null,
        collectFirst: true,
      };
      const input: TransferLeaseDto = {
        ...terms,
        targetRoomId,
        returnedKeyCount: number('keys'),
        initialWaterReading: number('initialWater'),
        initialPowerReading: number('initialPower'),
        inspectionNote: read(form, 'inspection') || undefined,
      };
      const { request } = await scope.enter(apartmentId);
      const { data } = await leaseTransferControllerPreview(id, terms, request);
      return { input, data };
    },
  });
  const review = quote.data?.data;
  const net = review?.netAmount;
  const allowed =
    net === 0 ||
    can(apartmentId, net > 0 ? 'payment:collect' : 'payment:refund');
  const success = useSuccess();
  const confirm = useMutation({
    mutationFn: async (form: FormData) => {
      const method = net === 0 ? undefined : paymentMethod(form);
      const target = await scope.enter(apartmentId);
      await target.cash.transfer(
        id,
        {
          ...quote.data.input,
          expectedNetAmount: net,
          ...(net > 0
            ? { paymentMethod: method, paymentAmount: net }
            : net < 0
              ? { refundMethod: method }
              : {}),
        },
        review.firstAmount ?? 0,
      );
    },
    onSuccess: () => {
      success('换房交接已完成 · ' + route);
      return done();
    },
  });
  return { quote, confirm, review, allowed };
}
