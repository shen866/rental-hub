import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerScheduleCheckout,
  leasesControllerCancelCheckout,
  leasesControllerPrepareCheckoutBills,
  leasesControllerQuoteCheckoutPayment,
  type LeaseRowDto,
  type LeaseCheckoutPlanDto,
  type SettleCheckoutDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/ActionError';
import { money } from '../../lib/money';
import MethodField from '../bills/MethodField';

/** 预约、补账、试算、收退确认分别提交。只有最后一步可以释放房间。 */
export default function Checkout({
  lease,
  today,
}: {
  lease: LeaseRowDto;
  today: string;
}) {
  const { scope, refresh, can, label } = useScope();
  const navigate = useNavigate();
  const [daily, setDaily] = useState(false);
  const { id, apartmentId, checkoutDate, roomNo, tenantName } = lease;
  const plan = useMutation({
    mutationFn: async (input: LeaseCheckoutPlanDto | null) => {
      const { request } = await scope.enter(apartmentId);
      if (input) await leasesControllerScheduleCheckout(id, input, request);
      else await leasesControllerCancelCheckout(id, request);
    },
    onSuccess: refresh,
  });
  const quote = useMutation({
    mutationFn: async (input: SettleCheckoutDto) => {
      const { request } = await scope.enter(apartmentId);
      const bills = await leasesControllerPrepareCheckoutBills(id, request);
      if (bills.data.length) return { unpaid: bills.data.length };
      const { data } = await leasesControllerQuoteCheckoutPayment(
        id,
        input,
        request,
      );
      return { unpaid: 0, quote: data, input };
    },
  });
  const review = quote.data?.quote;
  const net = review?.netAmount;
  const allowed =
    net === 0 ||
    can(apartmentId, net > 0 ? 'payment:collect' : 'payment:refund');
  const settle = useMutation({
    mutationFn: async (method: PaymentMethod) => {
      const target = await scope.enter(apartmentId);
      return (
        await target.cash.settle(id, {
          ...quote.data.input,
          expectedNetAmount: net,
          ...(net < 0
            ? { refundMethod: method }
            : net > 0
              ? { paymentAmount: net, paymentMethod: method }
              : {}),
        })
      ).data;
    },
  });
  /** 提交预约日与提前解约责任归属。 */
  function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!plan.isPending)
      plan.mutate({
        terminateDate: fields.get('day') as string,
        terminationReason: fields.get(
          'reason',
        ) as LeaseCheckoutPlanDto['terminationReason'],
      });
  }
  /** 试算和确认复用同一份验收输入，金额变化时作废旧试算。 */
  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (quote.isPending) return;
    const fields = new FormData(event.currentTarget);
    quote.mutate({
      finalWaterReading: Number(fields.get('water')),
      finalPowerReading: Number(fields.get('power')),
      inspectionNote: (fields.get('inspection') as string) || undefined,
      damageDeduction: Number(fields.get('damage')),
      rentSettlementMode: daily ? 'DAILY' : 'MONTHLY',
      dailyRent: daily ? Number(fields.get('daily')) : undefined,
    });
  }
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (review && allowed && settle.isIdle)
      settle.mutate(
        new FormData(event.currentTarget).get('method') as PaymentMethod,
      );
  }
  if (settle.isSuccess)
    return (
      <div role="status">
        退房结算完成 · {money(settle.data.settlementNetAmount)}
        {can(apartmentId, 'room:view') ? (
          <button onClick={() => void navigate('/rooms#apt-' + apartmentId)}>
            查看房态
          </button>
        ) : (
          <button onClick={refresh}>完成</button>
        )}
      </div>
    );
  return (
    <>
      <section className="card">
        <h3>
          {label(lease.apartmentId, lease.apartmentName)} · {roomNo} ·{' '}
          {tenantName}
        </h3>
        <p>
          {lease.startDate} 至 {lease.endDate ?? '无固定期限'}
        </p>
        {checkoutDate && <p>预约退房 · {checkoutDate}</p>}
      </section>
      <ActionError error={plan.error} />
      {!checkoutDate ? (
        <form onSubmit={schedule} className="stack">
          <label>
            退房日期
            <input
              name="day"
              type="date"
              min={lease.startDate}
              required
              defaultValue={today}
            />
          </label>
          <label>
            解约方式
            <select name="reason" required defaultValue="">
              <option disabled value="">
                请选择
              </option>
              <option value="MUTUAL">协商一致</option>
              <option value="TENANT">租客提出</option>
              <option value="LANDLORD">出租方提出</option>
            </select>
          </label>
          <button className="primary" disabled={plan.isPending}>
            确认预约退房
          </button>
        </form>
      ) : (
        <>
          {!review && (
            <button
              disabled={plan.isPending || quote.isPending}
              onClick={() => plan.mutate(null)}
            >
              取消退房预约
            </button>
          )}
          {checkoutDate > today ? (
            <small>预约日期到达后可办理退房结算。</small>
          ) : (
            <>
              <form onSubmit={calculate} hidden={Boolean(review)}>
                <div className="stack">
                  <h3>交接验收</h3>
                  <div className="pair">
                    <label>
                      水表终读数
                      <input
                        name="water"
                        type="number"
                        step="0.01"
                        required
                        min="0"
                      />
                    </label>
                    <label>
                      电表终读数
                      <input
                        name="power"
                        type="number"
                        step="0.01"
                        required
                        min="0"
                      />
                    </label>
                  </div>
                  <label>
                    交接验收说明
                    <input name="inspection" />
                  </label>
                  <label>
                    定损扣款（元）
                    <input
                      name="damage"
                      type="number"
                      required
                      step="0.01"
                      min="0"
                      defaultValue="0"
                    />
                  </label>
                  <label>
                    租金结算
                    <select
                      value={daily ? 'daily' : 'monthly'}
                      onChange={(e) => setDaily(e.target.value === 'daily')}
                    >
                      <option value="monthly">按月 · 完整月租不退</option>
                      <option value="daily">按日 · 按实际天数</option>
                    </select>
                  </label>
                  {daily && (
                    <label>
                      日租金（元）
                      <input
                        name="daily"
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                      />
                    </label>
                  )}
                  <ActionError error={quote.error} />
                  {Boolean(quote.data?.unpaid) && (
                    <div role="alert">
                      仍有未结费用，请先核对账单。
                      {can(apartmentId, 'bill:view') && (
                        <button
                          type="button"
                          onClick={() =>
                            void navigate('/bills', {
                              state: {
                                leaseId: id,
                                apartmentId,
                                roomNo,
                                tenantName,
                              },
                            })
                          }
                        >
                          查看账单
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    className="primary"
                    disabled={quote.isPending || plan.isPending}
                  >
                    补齐账单并试算
                  </button>
                </div>
              </form>
              {review && (
                <form onSubmit={confirm} className="stack">
                  <h3>核对结算单</h3>
                  {review.items.map((item, i) => (
                    <div key={i} className="line">
                      {item.name}
                      <strong>{money(item.amount)}</strong>
                    </div>
                  ))}
                  <strong>
                    {net < 0 ? '应退' : net > 0 ? '应补收' : '两清'}{' '}
                    {money(Math.abs(net))}
                  </strong>
                  {net !== 0 && <MethodField />}
                  {!allowed && <span role="alert">没有本次收退款权限</span>}
                  <ActionError error={settle.error} />
                  <button
                    type="button"
                    disabled={settle.isPending}
                    onClick={() => {
                      quote.reset();
                      settle.reset();
                    }}
                  >
                    返回重新试算
                  </button>
                  <button
                    className="primary"
                    disabled={!allowed || !settle.isIdle}
                  >
                    {net < 0
                      ? '确认已退款并结算'
                      : net > 0
                        ? '确认已补收并结算'
                        : '确认结算'}
                  </button>
                </form>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
