import { useLeaseTaskStep, type LeaseTask } from '../leases/useLeaseTask';
import { paymentMethod } from '../../components/business/payment';
import {
  pendingCash,
  leasesControllerCheckoutBalance,
  leasesControllerPrepareCheckoutBills,
  leasesControllerQuoteCheckoutPayment,
  leasesControllerScheduleCheckout,
  type LeaseCheckoutPlanDto,
  type LeaseRowDto,
  type SettleCheckoutDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { createPortal } from 'react-dom';
import { useState, type FormEvent } from 'react';
import { KeyHandover } from '../../components/business/KeyHandover';
import { useScope } from '../../auth/useScope';
import {
  PaymentMethodField,
  Notice,
  OperationError,
} from '../../components/business';
import {
  Drawer,
  Disclosure,
  LoadingState,
  DrawerFooter,
  Button,
  Card,
  Choice,
  DateField,
  FieldStack,
  FormItem,
  FormStack,
  Info,
  ListRow,
  Note,
  TextInput,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { useRead } from '../../auth/useRead';
import CashRecovery from '../bills/CashRecovery';
import { LeaseCollection } from '../leases/LeaseCollection';
import { CheckoutSummary } from './CheckoutSummary';
import type { FinalReadings } from './finalReadings';
import { FinalMeters } from './FinalMeters';

/** 试算不落账。单独收款可先补账，合并结算时只确认最终的净收付。 */
export default function Checkout({
  lease,
  done,
  task,
  cancelPlan,
  changed,
  mode,
  today,
}: {
  done: () => Promise<void>;
  changed: () => Promise<void>;
  task: LeaseTask;
  cancelPlan: () => void;
  mode: 'checkout' | 'schedule';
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
  const { scope, can } = useScope();

  const [previousNet, setPreviousNet] = useState<number>();
  const [collecting, setCollecting] = useState(false);
  const [editingMeters, editMeters] = useState(true);
  const [daily, setDaily] = useState(false);
  const { id, apartmentId, checkoutDate, roomNo } = lease;
  const scheduling = mode === 'schedule';

  const day = checkoutDate ?? today;
  const earliestDay = lease.startDate > today ? lease.startDate : today;
  const [plannedDay, setPlannedDay] = useState(
    lease.endDate && lease.endDate > earliestDay ? lease.endDate : earliestDay,
  );
  const early =
    !!lease.endDate && (scheduling ? plannedDay : day) < lease.endDate;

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
    onSuccess: () => {
      task.edit();
      editMeters(false);
    },
  });
  const readings = prepare.data;
  const plan = useMutation({
    mutationFn: async (input: LeaseCheckoutPlanDto) => {
      const { request } = await scope.enter(apartmentId);
      await leasesControllerScheduleCheckout(id, input, request);
    },
    onSuccess: done,
  });
  const quote = useMutation({
    mutationFn: async (input: SettleCheckoutDto) => {
      const { request } = await scope.enter(apartmentId);
      const { data } = await leasesControllerQuoteCheckoutPayment(
        id,
        input,
        request,
      );
      return { quote: data, input };
    },
  });
  const review = quote.data?.quote;

  const step = review ? 2 : editingMeters ? 0 : 1;
  useLeaseTaskStep(task, step, step > 0 ? previousStep : undefined);
  const net = review?.netAmount;
  const allowed =
    net === 0 ||
    can(apartmentId, net > 0 ? 'payment:collect' : 'payment:refund');
  const success = useSuccess();
  const settle = useMutation({
    mutationFn: async (form: FormData) => {
      const method = net === 0 ? undefined : paymentMethod(form);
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
      return done();
    },
  });
  const member = scope.apartments.find((m) => m.apartmentId === apartmentId);
  const receipt =
    settle.isError && member
      ? pendingCash(member.membershipId)?.receipt
      : undefined;
  const uncertain = receipt?.kind === 'settlement' && receipt.leaseId === id;
  const balance = useRead(
    apartmentId,
    ['checkout-balance', id, day],
    (r) => leasesControllerCheckoutBalance(id, r),
    !scheduling &&
      day <= today &&
      lease.startDate <= today &&
      !settle.isPending &&
      !uncertain &&
      !settle.isSuccess,
  );
  const current = balance.data;
  useDrawerBusy(
    prepare.isPending || plan.isPending || quote.isPending || settle.isPending,
  );
  /** 标题栏返回与底部返回保持一致，重新试算前放弃原来的确认金额。 */
  function previousStep() {
    if (review) {
      if (settle.isError) setPreviousNet(net);
      void balance.refetch();
      quote.reset();
      settle.reset();
    } else {
      editMeters(true);
      quote.reset();
    }
  }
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
    if (
      quote.isPending ||
      !readings ||
      !current ||
      plan.isPending ||
      balance.isFetching ||
      balance.error ||
      editingMeters ||
      review
    )
      return;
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
      settle.mutate(new FormData(event.currentTarget));
  }
  return (
    <>
      {collecting &&
        createPortal(
          <Drawer
            size="large"
            title="登记收款"
            onClose={() => setCollecting(false)}
            onBack={() => setCollecting(false)}
          >
            <LeaseCollection
              {...lease}
              done={() => {
                setCollecting(false);
                void balance.refetch();
                void changed();
              }}
            />
          </Drawer>,
          document.body,
        )}
      <OperationError error={plan.error} />
      {scheduling ? (
        <FormStack step onChangeCapture={task.edit} onSubmit={schedule}>
          <Note>预约后继续占用本房，办理退房结算后释放。</Note>
          <FormItem label="计划退房日期">
            <DateField
              label="计划退房日期"
              name="day"
              min={earliestDay}
              required
              value={plannedDay}
              onChange={(value) => {
                task.edit();
                setPlannedDay(value);
              }}
            />
          </FormItem>
          {early && (
            <FormItem label="解约方式">
              <Choice
                label="解约方式"
                name="reason"
                onChange={task.edit}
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
          {uncertain ? (
            <Card stack>
              <strong>退房结算结果待核对</strong>
              <Note>尚未收到结算结果，请核对原交易，不要重复收退。</Note>
              {member && <CashRecovery member={member} />}
            </Card>
          ) : lease.startDate > today ? (
            <Note>起租日 {lease.startDate} 起可办理退房结算。</Note>
          ) : day > today ? (
            <>
              <Note>已预约 {day} 退房。提前交还请先取消该预约。</Note>
              <Button onClick={cancelPlan}>取消预约并办理退房</Button>
            </>
          ) : !current ? (
            balance.error ? (
              <Notice
                error={balance.error}
                busy={balance.isFetching}
                retry={() => void balance.refetch()}
              />
            ) : (
              <LoadingState>正在读取账款与押金…</LoadingState>
            )
          ) : (
            <>
              <div hidden={!editingMeters}>
                <Card className="tw:mb-md">
                  <Info label="退房日期">
                    {day}
                    {day === today ? ' · 今天' : ''}
                  </Info>
                </Card>
                <FinalMeters
                  edit={task.edit}
                  hidden={!editingMeters}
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
              <FormStack
                step
                onSubmit={calculate}
                hidden={editingMeters || Boolean(review)}
              >
                <FieldStack
                  disabled={
                    quote.isPending || plan.isPending || balance.isFetching
                  }
                >
                  <Card as="section" stack>
                    <h3>房屋交接</h3>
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
                  </Card>
                  <KeyHandover
                    holding={current.keyHolding}
                    balance={current.keyDepositBalance}
                  />
                  <Card as="section" stack>
                    <Disclosure summary="定损赔偿与其他费用（如有）">
                      <div className="tw:grid tw:gap-md tw:mt-md">
                        <TextInput
                          decimal
                          label="定损赔偿（元）"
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
                      </div>
                    </Disclosure>
                  </Card>
                  <Card as="section">
                    <h3>账款与押金</h3>
                    <Info label="原待收账款">
                      {money(current.unpaidAmount)}
                    </Info>
                    <Info label="房租押金">
                      {money(current.roomDepositBalance)}
                    </Info>
                    <Info label="交接日期">{day}</Info>
                    <Info label="钥匙押金">
                      {money(current.keyDepositBalance)} ·{' '}
                      {current.keyHolding ?? '待核对'} 把
                    </Info>

                    <Info label="终读数">
                      水 {readings?.finalWaterReading} 吨 · 电{' '}
                      {readings?.finalPowerReading} 度
                    </Info>

                    {current.unpaidAmount > 0 &&
                      can(apartmentId, 'bill:view') &&
                      can(apartmentId, 'payment:collect') && (
                        <ListRow
                          icon="Charge"
                          title="单独收款"
                          description="未单独收取的账款并入本次结算"
                          tail={money(current.unpaidAmount)}
                          onClick={() => setCollecting(true)}
                        />
                      )}
                  </Card>
                  <Card stack as="section">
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
                  </Card>
                  {balance.error && (
                    <Notice
                      error={balance.error}
                      busy={balance.isFetching}
                      retry={() => void balance.refetch()}
                    />
                  )}
                  <OperationError error={quote.error} />
                  <DrawerFooter>
                    <div className="tw:grid tw:grid-cols-[auto_1fr] tw:gap-sm">
                      <Button
                        appearance="soft"
                        type="button"
                        onClick={previousStep}
                      >
                        上一步
                      </Button>

                      <Button
                        type="submit"
                        disabled={!!balance.error || !readings}
                      >
                        {quote.isPending ? '正在试算…' : '核对结算单'}
                      </Button>
                    </div>
                  </DrawerFooter>
                </FieldStack>
              </FormStack>
              {review && (
                <FormStack step onSubmit={confirm}>
                  {previousNet != null && previousNet !== net && (
                    <Note>
                      金额已变化，上次
                      {previousNet === 0
                        ? '无需收付'
                        : (previousNet < 0 ? '应退 ' : '应收 ') +
                          money(Math.abs(previousNet))}
                      ，请重新核对。
                    </Note>
                  )}
                  <CheckoutSummary
                    quote={review}
                    description={
                      day +
                      ' · ' +
                      (early
                        ? '提前解约'
                        : lease.endDate
                          ? '到期交还'
                          : '不定期退房')
                    }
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
                  <Note>
                    确认后结束履约，释放 {roomNo} 房间并生成结算记录。
                  </Note>
                  {!allowed && <span role="alert">没有本次收退款权限</span>}
                  <OperationError error={settle.error} />
                  <DrawerFooter>
                    <div className="tw:grid tw:grid-cols-[auto_minmax(0,1fr)] tw:gap-sm">
                      <Button
                        appearance="soft"
                        type="button"
                        disabled={settle.isPending}
                        onClick={previousStep}
                      >
                        {settle.isError ? '重新试算' : '返回修改'}
                      </Button>

                      <Button
                        type="submit"
                        disabled={!allowed || !settle.isIdle}
                      >
                        {settle.isPending
                          ? '正在结算…'
                          : net === 0
                            ? '确认结清并退房'
                            : (net < 0 ? '确认已退款 ' : '确认已收款 ') +
                              money(Math.abs(net))}
                      </Button>
                    </div>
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
