import { useState, type FormEvent } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  leaseTransferControllerSchedule,
  leaseTransferControllerCancel,
  leaseTransferControllerPreview,
  roomsControllerListOptions,
  type LeaseDetailResponseDto,
  type TransferLeaseDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import MethodField from '../bills/MethodField';
import ActionError from '../../components/ActionError';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';

/** 按交接日查可换房源，计划落库后才进入验收。 */
export default function Transfer({
  lease,
  apartmentId,
  today,
  changed,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  today: string;
  changed: () => void;
}) {
  const { scope, can, refresh } = useScope();
  const { id, plannedTransferRoomId: targetRoomId } = lease;
  const [day, setDay] = useState(
    lease.plannedTransferDate?.slice(0, 10) ?? today,
  );
  const [keyword, search] = useState('');
  const rooms = useQuery({
    queryKey: [
      ...scope.queryKey,
      apartmentId,
      'targets',
      id,
      day,
      keyword,
      targetRoomId,
    ],
    enabled: !!day,
    queryFn: async () => {
      const target = await scope.enter(apartmentId);
      return (
        await roomsControllerListOptions(
          {
            status: 'VACANT',
            availableFrom: day,
            transferLeaseId: id,
            keyword: keyword || undefined,
            roomId: targetRoomId ?? undefined,
            pageSize: 50,
          },
          target.request,
        )
      ).data;
    },
  });
  const plan = useMutation({
    mutationFn: async (form: FormData | null) => {
      const { request } = await scope.enter(apartmentId);
      if (!form) await leaseTransferControllerCancel(id, request);
      else
        await leaseTransferControllerSchedule(
          id,
          {
            targetRoomId: form.get('target') as string,
            handoverDate: day,
            planNote: (form.get('planNote') as string) || undefined,
          },
          request,
        );
    },
    onSuccess: () => {
      search('');
      changed();
    },
  });
  const original = lease.transferDefaults ?? lease;
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[original.rentCycle];
  const fees = original.effectiveFees ?? original.fees;
  const quote = useMutation({
    mutationFn: async (form: FormData) => {
      const number = (key: string) => Number(form.get(key));
      const terms = {
        handoverDate: day,
        finalWaterReading: number('finalWater'),
        finalPowerReading: number('finalPower'),
        rentAmount: number('nextRent'),
        fees: fees.flatMap(({ name }, index) => {
          const amount = number('fee' + index);
          return amount > 0 ? [{ name, amount }] : [];
        }),
        roomDepositAmount: number('nextDeposit'),
        transferFeeAmount: number('transferFee'),
        newEndDate: (form.get('nextEnd') as string) || null,
        collectFirst: true,
      };
      const input: TransferLeaseDto = {
        ...terms,
        targetRoomId,
        initialWaterReading: number('initialWater'),
        initialPowerReading: number('initialPower'),
        inspectionNote: (form.get('inspection') as string) || undefined,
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
  const confirm = useMutation({
    mutationFn: async (method: PaymentMethod) => {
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
  });
  /** 已确认的金额仅可随对应的试算快照提交一次。 */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!targetRoomId) plan.mutate(form);
    else if (!review) quote.mutate(form);
    else if (allowed && confirm.isIdle)
      confirm.mutate(form.get('method') as PaymentMethod);
  }
  if (confirm.isSuccess)
    return (
      <div role="status">
        换房完成 · 净额 {money(net)}
        <button onClick={refresh}>回查租约</button>
      </div>
    );
  const target = rooms.data?.items.find((r) => r.id === targetRoomId);
  return (
    <form className="stack" onSubmit={submit}>
      <ActionError
        error={rooms.error ?? plan.error ?? quote.error ?? confirm.error}
      />
      {!targetRoomId ? (
        <>
          <label>
            交接日
            <input
              type="date"
              min={today}
              value={day}
              onChange={(e) => setDay(e.target.value)}
              required
            />
          </label>
          <label>
            查找房号
            <input value={keyword} onChange={(e) => search(e.target.value)} />
          </label>
          <label>
            目标空房
            <select name="target" required key={day + keyword} defaultValue="">
              <option value="">
                请选择{rooms.data?.total > 50 ? '（请按房号缩小范围）' : ''}
              </option>
              {rooms.data?.items.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.roomNo}
                </option>
              ))}
            </select>
          </label>
          <label>
            换房备注
            <input name="planNote" />
          </label>
          <button className="primary" disabled={plan.isPending || !rooms.data}>
            预约换房
          </button>
        </>
      ) : (
        <>
          <strong>
            {day} 换入 {target?.roomNo ?? targetRoomId} · {lease.planNote}
          </strong>
          {!review && (
            <button
              type="button"
              disabled={plan.isPending || quote.isPending || confirm.isPending}
              onClick={() => plan.mutate(null)}
            >
              取消换房预约
            </button>
          )}
          {day > today ? (
            <small>交接日到达后可办理换房。</small>
          ) : (
            <>
              <div className="stack" hidden={!!review}>
                <small>
                  旧房计租至交接前一日，新房当日起按月计租并收首期。附加费按原约折算，填
                  0 停收。
                </small>
                {fees.map((fee, index) => (
                  <label key={fee.name}>
                    {fee.name}（元 / 月）
                    <input
                      required
                      type="number"
                      min="0"
                      step=".01"
                      name={'fee' + index}
                      defaultValue={
                        Math.round((fee.amount * 100) / months) / 100
                      }
                    />
                  </label>
                ))}
                <div className="pair">
                  {[
                    ['finalWater', '原房水表'],
                    ['finalPower', '原房电表'],
                    ['initialWater', '新房水表'],
                    ['initialPower', '新房电表'],
                    ['nextRent', '新月租'],
                    ['nextDeposit', '新押金', original.depositAmount],
                    ['transferFee', '换房费', 0],
                  ].map(([key, label, initial]) => (
                    <label key={key}>
                      {label}
                      <input
                        required
                        name={String(key)}
                        type="number"
                        step=".01"
                        min={key === 'nextRent' ? 0.01 : 0}
                        defaultValue={initial}
                      />
                    </label>
                  ))}
                </div>
                <label>
                  新到期日（留空为不定期）
                  <input name="nextEnd" type="date" min={day} />
                </label>
                <label>
                  交接说明
                  <input name="inspection" />
                </label>
                <button disabled={quote.isPending || plan.isPending}>
                  试算换房
                </button>
              </div>
              {review && (
                <>
                  <span>
                    原租金调整 {money(review.rentAdjustmentAmount)} · 押金差额{' '}
                    {money(review.roomDepositDifference)}
                  </span>
                  <span>
                    新房首期 {money(review.firstAmount ?? 0)} · 换房费{' '}
                    {money(quote.data.input.transferFeeAmount)}
                  </span>
                  <strong>
                    {net < 0 ? '应退' : '应收'} {money(Math.abs(net))}
                  </strong>
                  {net !== 0 && <MethodField />}
                  <button
                    className="primary"
                    disabled={!allowed || !confirm.isIdle}
                  >
                    {allowed ? '确认换房并结算' : '缺少收付权限'}
                  </button>
                  <button
                    type="button"
                    disabled={confirm.isPending}
                    onClick={() => {
                      confirm.reset();
                      quote.reset();
                    }}
                  >
                    重新试算
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
    </form>
  );
}
