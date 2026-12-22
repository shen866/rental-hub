import {
  leasesControllerCheckoutBalance,
  leasesControllerPrepareCheckoutBills,
  leasesControllerQuoteCheckoutPayment,
  leasesControllerScheduleCheckout,
  type LeaseCheckoutPlanDto,
  type LeaseRowDto,
  type PaymentMethod,
  type SettleCheckoutDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import {
  PaymentMethodField,
  OperationError,
  SettlementBreakdown,
} from '../../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  Choice,
  DateField,
  FieldStack,
  FormItem,
  FormStack,
  Grid,
  Info,
  ListRow,
  Note,
  TextInput,
  useDrawerBusy,
  useSuccess,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';
import { useDrawerStep } from '../../components/business';
import { FinalMeters, type FinalReadings } from './FinalMeters';

/** 试算不落账。单独收款可先补账，合并结算时只确认最终的净收付。 */
export default function Checkout({
  lease,
  planned,
  mode,
  collect,
  today,
}: {
  planned: () => Promise<void>;
  mode: string;
  collect: () => void;
  lease: Pick<
    LeaseRowDto,
    | 'id'
    | 'apartmentId'
    | 'checkoutDate'
    | 'roomNo'
    | 'tenantName'
    | 'apartmentName'
    | 'startDate'
    | 'endDate'
  >;
  today: string;
}) {
  const { scope, refresh, can, label } = useScope();
  const [daily, setDaily] = useState(false);
  const { id, apartmentId, checkoutDate, roomNo, tenantName } = lease;
  const scheduling = mode === '预约退房';
  const title = label(apartmentId, lease.apartmentName) + ' · ' + roomNo;
  const day = checkoutDate ?? today;
  const [plannedDay, setPlannedDay] = useState(
    lease.endDate ?? (lease.startDate > today ? lease.startDate : today),
  );
  const early =
    !!lease.endDate && (scheduling ? plannedDay : day) < lease.endDate;

  const balance = useRead(
    apartmentId,
    ['checkout-balance', id, day],
    (r) => leasesControllerCheckoutBalance(id, r),
    !scheduling && day <= today,
  );
  const current = balance.data;
  const prepare = useMutation({
    mutationFn: async (input: FinalReadings) => {
      await leasesControllerPrepareCheckoutBills(
        id,
        (await scope.enter(apartmentId)).request,
      );
      const updated = await balance.refetch();
      if (updated.error) throw updated.error;
      return input;
    },
  });
  const readings = prepare.data;
  const plan = useMutation({
    mutationFn: async (input: LeaseCheckoutPlanDto) => {
      const { request } = await scope.enter(apartmentId);
      await leasesControllerScheduleCheckout(id, input, request);
    },
    onSuccess: planned,
  });
  const quote = useMutation({
    mutationFn: async (input: SettleCheckoutDto) => {
      const { request } = await scope.enter(apartmentId);
      const { data } = await leasesControllerQuoteCheckoutPayment(
        id,
        input,
        request,
      );
      // 报价分项可能同名，接口没有分项 ID，每次拿到新报价时为其分配展示标识。
      return {
        quote: {
          ...data,
          items: data.items.map((item) => ({
            ...item,
            id: crypto.randomUUID(),
          })),
        },
        input,
      };
    },
  });
  const review = quote.data?.quote;

  useDrawerStep(review ? 2 : readings ? 1 : 0);
  const net = review?.netAmount;
  const allowed =
    net === 0 ||
    can(apartmentId, net > 0 ? 'payment:collect' : 'payment:refund');
  const success = useSuccess();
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
    onSuccess: ({ settlementNetAmount: amount }) => {
      const result =
        amount === 0
          ? '已结清'
          : (amount < 0 ? '已退款 ' : '已补收 ') + money(Math.abs(amount));
      success('退房结算完成 · ' + result);
      refresh();
    },
  });
  useDrawerBusy(
    prepare.isPending || plan.isPending || quote.isPending || settle.isPending,
  );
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
    if (quote.isPending || !readings || !current || plan.isPending) return;
    const fields = new FormData(event.currentTarget);
    const extra = Number(fields.get('extra'));
    const note = fields.get('inspection');
    const condition = fields.get('condition');
    quote.mutate({
      ...(!checkoutDate
        ? {
            handoverToday: today,
            handoverReason: early
              ? (fields.get('reason') as SettleCheckoutDto['handoverReason'])
              : undefined,
          }
        : {}),
      returnedKeyCount: Number(fields.get('keys')),
      keyRefundAmount: Number(fields.get('keyRefund')),
      extraFees: extra > 0 ? [{ name: '其他费用', amount: extra }] : undefined,
      ...readings,
      inspectionNote: [condition, note]
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter(Boolean)
        .join(' · '),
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
  return (
    <>
      <Note>
        {title} · {tenantName}
      </Note>
      <OperationError error={plan.error} />
      {scheduling ? (
        <FormStack step onSubmit={schedule}>
          <FormItem label="计划退房日期">
            <DateField
              label="计划退房日期"
              name="day"

              min={lease.startDate > today ? lease.startDate : today}
              max={lease.endDate ?? undefined}
              required
              value={plannedDay}
              onChange={setPlannedDay}
            />
          </FormItem>
          {early && (
            <FormItem label="解约方式">
              <Choice
                label="解约方式"
                name="reason"
                required
                defaultValue=""
                options={[
                  { value: '', label: '请选择', disabled: true },
                  { value: 'MUTUAL', label: '协商一致' },
                  { value: 'TENANT', label: '租客提出' },
                  { value: 'LANDLORD', label: '出租方提出' },
                ]}
              />
            </FormItem>
          )}
          <DrawerFooter>
            <Button type="submit" disabled={plan.isPending}>
              确认预约
            </Button>
          </DrawerFooter>
        </FormStack>
      ) : (
        <>
          {day > today ? (
            <small>已预约 {day} 退房。提前交还请先取消该预约。</small>
          ) : !current ? (
            balance.error ? (
              <>
                <OperationError error={balance.error} />
                <Button onClick={() => void balance.refetch()}>重新读取</Button>
              </>
            ) : (
              <small role="status">正在读取账款与押金…</small>
            )
          ) : (
            <>
              <div hidden={!!readings}>
                <FinalMeters
                  hidden={!!readings}
                  balance={current}
                  allow={
                    can(apartmentId, 'meter:record') &&
                    can(apartmentId, 'meter:transition_confirm')
                  }
                  busy={prepare.isPending}
                  next={prepare.mutate}
                />
                <OperationError error={prepare.error} />
              </div>
              {readings && (
                <FormStack
                  step
                  className=""
                  onSubmit={calculate}
                  hidden={Boolean(review)}
                >
                  <FieldStack disabled={quote.isPending || plan.isPending}>
                    <div>
                      <Info label="待收账款">
                        {money(current.unpaidAmount)}
                      </Info>
                      <Info label="持有押金">
                        {money(current.roomDepositBalance)}
                      </Info>
                      <Info label="交接日期">{day}</Info>
                      <Info label="钥匙押金">
                        {money(current.keyDepositBalance)} ·{' '}
                        {current.keyHolding ?? '待核对'} 把
                      </Info>
                    </div>
                    <Info label="终读数">
                      水 {readings.finalWaterReading} 吨 · 电{' '}
                      {readings.finalPowerReading} 度
                    </Info>

                    {current.unpaidAmount > 0 &&
                      can(apartmentId, 'bill:view') &&
                      can(apartmentId, 'payment:collect') && (
                        <ListRow
                          icon="Charge"
                          title="单独收款"
                          description="也可在下方合并结算"
                          tail={money(current.unpaidAmount)}
                          onClick={collect}
                        />
                      )}

                    {!checkoutDate && early && (
                      <FormItem label="解约方式">
                        <Choice
                          label="解约方式"
                          name="reason"
                          required
                          defaultValue=""
                          options={[
                            { value: '', label: '请选择', disabled: true },
                            { value: 'MUTUAL', label: '协商一致' },
                            { value: 'TENANT', label: '租客提出' },
                            { value: 'LANDLORD', label: '出租方提出' },
                          ]}
                        />
                      </FormItem>
                    )}
                    <h3>交接验收</h3>
                    <FormItem label="验房结果">
                      <Choice
                        label="验房结果"
                        name="condition"
                        options={[
                          ...['完好', '需维修', '物品缺失'].map((value) => ({
                            value: value,
                            label: value,
                          })),
                        ]}
                      />
                    </FormItem>
                    <Grid columns={2}>
                      <TextInput
                        label="交还钥匙（把）"
                        type="number"
                        name="keys"
                        required
                        min={0}
                        max={current.keyHolding ?? undefined}
                        step={1}
                        defaultValue={current.keyHolding ?? ''}
                      />
                      <TextInput
                        decimal
                        label="退还钥匙押金（元）"
                        name="keyRefund"
                        required
                        min={0}
                        max={current.keyDepositBalance}
                        defaultValue={current.keyDepositBalance}
                      />
                    </Grid>
                    {current.keyDepositBalance > 0 && (
                      <small>未退部分将扣除，请按实际交接填写。</small>
                    )}

                    <TextInput label="交接说明" name="inspection" />
                    <TextInput
                      decimal
                      label="赔偿（元）"
                      name="damage"
                      required
                      min="0"
                      defaultValue="0"
                    />
                    <TextInput
                      decimal
                      label="其他费用（元）"
                      name="extra"
                      min="0"
                      defaultValue="0"
                      required
                    />
                    <FormItem label="租金结算">
                      <Choice
                        label="租金结算"
                        value={daily ? 'daily' : 'monthly'}
                        onChange={(next) => setDaily(next === 'daily')}
                        options={[
                          { value: 'monthly', label: '按月 · 完整月租不退' },
                          { value: 'daily', label: '按日 · 按实际天数' },
                        ]}
                      />
                    </FormItem>
                    {daily && (
                      <TextInput
                        decimal
                        label="日租金（元）"
                        name="daily"
                        min="0.01"
                        required
                      />
                    )}
                    <OperationError error={quote.error} />
                    <DrawerFooter>
                      <Button
                        appearance="link"
                        type="button"
                        onClick={() => {
                          prepare.reset();
                          quote.reset();
                        }}
                      >
                        返回抄表
                      </Button>

                      <Button type="submit">
                        {quote.isPending ? '正在试算…' : '核对结算单'}
                      </Button>
                    </DrawerFooter>
                  </FieldStack>
                </FormStack>
              )}
              {review && (
                <FormStack step onSubmit={confirm}>
                  <SettlementBreakdown
                    title="合并结算明细"
                    items={review.items}
                    net={net}
                  />
                  <Card as="section" stack>
                    <span>
                      水表 {readings?.finalWaterReading} · 电表{' '}
                      {readings?.finalPowerReading} · {readings?.meterNote}
                    </span>
                    <span>验房结果 · {quote.data.input.inspectionNote}</span>
                    <span>
                      交还钥匙 {quote.data.input.returnedKeyCount} 把 ·
                      退还钥匙押金 {money(quote.data.input.keyRefundAmount)}
                    </span>
                    <span>合并原待收 {money(review.mergedAmount)}</span>
                    <span>押金抵扣 {money(review.depositOffsetAmount)}</span>
                    {net === 0 && <strong>无现金收付</strong>}
                  </Card>
                  {net !== 0 && <PaymentMethodField label="结算方式" />}
                  {!allowed && <span role="alert">没有本次收退款权限</span>}
                  <OperationError error={settle.error} />
                  <DrawerFooter>
                    <Button
                      appearance="link"
                      type="button"
                      disabled={settle.isPending}
                      onClick={() => {
                        void balance.refetch();
                        quote.reset();
                        settle.reset();
                      }}
                    >
                      返回重新试算
                    </Button>

                    <Button type="submit" disabled={!allowed || !settle.isIdle}>
                      {net < 0
                        ? '确认已退款并结算'
                        : net > 0
                          ? '确认已补收并结算'
                          : '确认结算'}
                    </Button>
                  </DrawerFooter>
                </FormStack>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
