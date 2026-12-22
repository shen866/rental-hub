import { clsx } from 'clsx';
import {
  feeTypesControllerList,
  leasesControllerCreate,
  leasesControllerInitialRent,
  roomsControllerGetById,
  type Booking,
  type CreateLeaseDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { pickerLayout } from '../../styles/drawerLayouts';
import { useScope } from '../../auth/useScope';
import { OperationError, ReadingFields } from '../../components/business';
import {
  Button,
  Card,
  Choice,
  DateField,
  Drawer,
  FieldStack,
  FormItem,
  FormStack,
  Grid,
  Steps,
  TextInput,
} from '../../components/ui';
import { money } from '../../lib/money';
import { roomSpec } from '../rooms/useInventory';
import { FieldActions } from './FieldActions';
import { SignBody } from './SignBody';
import { signingSteps, termEnd } from './signingTerms';
import { SignRoom } from './SignRoom';

/** 以选中房间所属公寓签约。核对阶段固定提交快照，保留表单供返回修改。 */
export default function SignLease({
  room,
  today,
  onSigned,
  onClose,
  onBack,
  canChangeRoom,
  booking,
  contact,
  visitId,
}: {
  room: WorkspaceRoomDto;
  onClose: () => void;
  onBack: () => void;
  canChangeRoom?: boolean;
  booking?: Booking;
  visitId?: string;
  contact?: Pick<Booking, 'contactName' | 'phone'>;
  today: string;
  onSigned: () => void;
}) {
  const { scope, can, label } = useScope();
  const [cycle, setCycle] = useState<CreateLeaseDto['rentCycle']>('MONTHLY');
  const periods = { MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' };
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[cycle];
  const [fees, showFees] = useState(false);

  const [start, setStart] = useState(booking?.checkInDate ?? today);
  const [term, setTerm] = useState('12');
  const end = termEnd(start, Number(term));
  const [defaults, chooseFee] = useState<Record<string, string>>({});
  const [extras, changeExtras] = useState<string[]>([]);
  const [rent, setRent] = useState<string>();
  const detail = useQuery({
    queryKey: [...scope.queryKey, room.apartmentId, 'room', room.roomId],
    enabled: can(room.apartmentId, 'room:view'),
    queryFn: async ({ signal }) => {
      const { data } = await roomsControllerGetById(room.roomId, {
        ...(await scope.enter(room.apartmentId)).request,
        signal,
      });
      if (!data) throw new Error('未找到房间');
      return data;
    },
  });
  const types = useQuery({
    queryKey: [...scope.queryKey, room.apartmentId, 'feeTypes'],

    queryFn: async () =>
      (
        await feeTypesControllerList(
          (await scope.enter(room.apartmentId)).request,
        )
      ).data,
  });
  // 首期试算只随核对动作执行，签约成功后的房态刷新不可再次试算。
  const quote = useMutation({
    gcTime: 0,
    mutationFn: async (input: CreateLeaseDto) =>
      (
        await leasesControllerInitialRent(
          input,
          (await scope.enter(room.apartmentId)).request,
        )
      ).data,
  });
  const draft = quote.variables;
  const total = quote.data?.netAmount;
  const create = useMutation({
    onSuccess: onSigned,
    mutationFn: async (data: CreateLeaseDto) => {
      const target = await scope.enter(room.apartmentId);
      return (
        await leasesControllerCreate(
          { ...data, expectedInitialRent: quote.data.rent },
          target.request,
        )
      ).data;
    },
  });
  /** 只提交本次确认的条款与交接读数。 */
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!end) return;
    if (!fees) {
      showFees(true);
      return;
    }
    if (draft) return;
    const form = new FormData(event.currentTarget);
    const read = (name: string) => (form.get(name) as string).trim();
    quote.mutate({
      roomId: room.roomId,
      tenant: {
        name: read('name'),
        phone: read('phone'),
      },
      startDate: read('start'),
      endDate: end,
      rentCycle: cycle,
      bookingId: booking?.id,
      visitId,
      paymentDay: Number(read('paymentDay')) || undefined,
      note: read('note') || undefined,
      autoRenew: form.has('autoRenew'),
      fees: extras.map((key) => ({
        name: read('fee-' + key),
        amount:
          (Math.round(Number(read('amount-' + key)) * 100) * months) / 100,
      })),
      rentAmount: (Math.round(Number(read('rent')) * 100) * months) / 100,
      roomDepositAmount: Number(read('deposit')),
      initialWaterReading: Number(read('water')),
      initialPowerReading: Number(read('power')),
      waterUnitPrice: Number(read('waterPrice')),
      powerUnitPrice: Number(read('powerPrice')),
    });
  }
  function previous() {
    if (draft) {
      create.reset();
      quote.reset();
    } else if (fees) showFees(false);
    else onBack();
  }
  const monthly = detail.data?.targetRent;
  const prices = [
    ['rent', '月租金（元）', monthly ?? ''],
    [
      'deposit',
      '房租押金（元）',
      monthly ? (Math.round(monthly * 100) * 2) / 100 : '',
    ],
    [
      'waterPrice',
      '水费（元 / 吨）',
      detail.data?.apartment?.defaultWaterUnitPrice ?? '',
    ],
    [
      'powerPrice',
      '电费（元 / 度）',
      detail.data?.apartment?.defaultPowerUnitPrice ?? '',
    ],
  ] as const;
  function priceField([name, title, amount]: (typeof prices)[number]) {
    return (
      <TextInput
        decimal
        key={name}
        label={title}
        name={name}
        {...(name === 'rent'
          ? {
              value: rent ?? amount,
              onChange: (event) => setRent(event.target.value),
            }
          : { defaultValue: amount })}
        min={name === 'deposit' ? 0 : 0.01}
        required
      />
    );
  }
  const step = draft ? 3 : fees ? 2 : 1;
  const [valid, setValid] = useState(false);
  const formId = useId();
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    scroll.current?.scrollTo(0, 0);
  }, [step]);
  return (
    <Drawer
      busy={quote.isPending || create.isPending}
      bodyClassName="tw:flex tw:flex-col tw:flex-1"
      title="创建租约"
      className={signDrawerClasses}
      footerClassName={signFooterClasses}
      grouped
      onBack={previous}
      onClose={onClose}
      footer={
        !detail.isLoading &&
        (draft ? (
          <>
            <b>
              {quote.data
                ? (total < 0 ? '剩余预收 ' : '首期待收 ') +
                  money(Math.abs(total))
                : '核对首期账单'}
            </b>
            <Button
              className="tw:min-w-26 tw:min-h-submit"
              disabled={
                !quote.data ||
                quote.isPending ||
                !!quote.error ||
                create.isPending ||
                create.isError
              }
              onClick={() => create.mutate(draft)}
            >
              确认签约
            </Button>
          </>
        ) : (
          <>
            <div>
              <b>
                {fees
                  ? '月租 ' + money(Number(rent ?? monthly ?? 0))
                  : '租期 ' + term + ' 个月'}
              </b>
              <small className="tw:block">
                {fees ? '押金另计' : end ? end + ' 到期' : '请选择到期日'}
              </small>
            </div>
            <Button
              className="tw:min-w-26 tw:min-h-submit"
              type="submit"
              form={formId}
              disabled={!end || !valid}
            >
              {fees ? '核对合同' : '下一步'}
            </Button>
          </>
        ))
      }
    >
      <Steps items={signingSteps} current={step} />
      {detail.isLoading ? (
        <small role="status">正在读取房间报价…</small>
      ) : (
        <>
          <FormStack
            id={formId}
            onValidityChange={setValid}
            hidden={!!draft}
            className="tw:flex tw:flex-col tw:min-h-0 tw:flex-1 tw:when-hidden:hidden"
            onSubmit={review}
          >
            <SignBody ref={scroll}>
              <SignRoom
                title={
                  label(room.apartmentId, room.apartmentName) +
                  ' · ' +
                  room.roomNo
                }
                description={roomSpec(detail.data)}
                change={canChangeRoom ? onBack : undefined}
              />
              <FieldStack hidden={fees}>
                <Card as="section" stack>
                  <h3>租客信息</h3>
                  <TextInput
                    label="租客姓名"
                    name="name"
                    maxLength={32}
                    autoComplete="off"
                    defaultValue={contact?.contactName ?? ''}
                    required
                    pattern=".*\S.*"
                  />
                  <TextInput
                    label="手机号"
                    name="phone"
                    maxLength={11}
                    placeholder="11 位手机号"
                    defaultValue={contact?.phone ?? ''}
                    type="tel"
                    required
                    pattern="1[3-9][0-9]{9}"
                  />
                </Card>
                <Card as="section" stack>
                  <h3>租期</h3>
                  <Grid columns={2}>
                    <FormItem label="起租日期">
                      <DateField
                        label="起租日期"
                        min={today}
                        name="start"

                        value={start}
                        onChange={(next) => setStart(next)}
                        required
                      />
                    </FormItem>
                    <TextInput
                      label="租期（月）"
                      name="months"
                      type="number"
                      required
                      min="1"
                      step="1"
                      value={term}
                      onChange={(event) => setTerm(event.target.value)}
                    />
                  </Grid>
                  <small>到期日 {end || '—'}</small>
                  <TextInput
                    label="到期转不定期"
                    type="checkbox"
                    name="autoRenew"
                    defaultChecked
                  />
                </Card>
              </FieldStack>
              <FieldStack hidden={!fees} disabled={!fees}>
                <Card as="section" stack>
                  <h3>租金与押金</h3>
                  <FormItem label="付款周期">
                    <Choice
                      label="付款周期"
                      value={cycle}
                      onChange={(v) => setCycle(v as typeof cycle)}
                      options={Object.entries(periods).map(
                        ([value, label]) => ({ value, label }),
                      )}
                    />
                  </FormItem>
                  <small>
                    租金与附加费按月填写，每期按 {months}{' '}
                    个月计算，首期以试算为准。
                  </small>
                  <Grid columns={2}>{prices.slice(0, 2).map(priceField)}</Grid>
                  <TextInput
                    label="每期付款日"
                    key={start}
                    name="paymentDay"
                    type="number"
                    min="1"
                    max="31"
                    required
                    defaultValue={Number(start.slice(-2))}
                  />
                  <small>押金单独登记，不计入租金收入。</small>
                  {detail.error && (
                    <small role="alert">
                      房间报价读取失败，请手动核对租金和水电单价。
                    </small>
                  )}
                </Card>
                <Card as="section" stack>
                  <h3>水电单价与入住底数</h3>
                  <Grid columns={2}>{prices.slice(2).map(priceField)}</Grid>
                  <ReadingFields water="water" power="power" suffix="底数" />
                </Card>
                <Card as="section" stack>
                  <h3>合同内附加费</h3>
                  <OperationError error={types.error} />
                  {extras.map((key) => (
                    <FieldActions key={key}>
                      <FormItem label="费用名称">
                        <Choice
                          name={'fee-' + key}
                          onChange={(value) =>
                            chooseFee((old) => ({ ...old, [key]: value }))
                          }
                          label="费用名称"
                          required
                          defaultValue=""
                          options={[
                            { value: '', label: '请选择', disabled: true },
                            ...(types.data?.map((t) => ({
                              value: t.name,
                              label: t.name,
                            })) ?? []),
                          ]}
                        />
                      </FormItem>
                      <TextInput
                        decimal
                        label="每月金额"
                        name={'amount-' + key}
                        key={defaults[key] ?? ''}
                        defaultValue={
                          types.data?.find(
                            (t) =>
                              t.name === defaults[key] && t.cycle === 'MONTHLY',
                          )?.defaultPrice ?? ''
                        }
                        min=".01"
                        required
                      />
                      <Button
                        icon="Trash"
                        label="删除附加费"
                        appearance="outlinedIcon"
                        onClick={() =>
                          changeExtras(extras.filter((v) => v !== key))
                        }
                      />
                    </FieldActions>
                  ))}
                  <Button
                    appearance="soft"
                    disabled={
                      !types.data?.length ||
                      extras.length >= Math.min(20, types.data.length)
                    }
                    onClick={() =>
                      changeExtras([...extras, crypto.randomUUID()])
                    }
                  >
                    添加附加费
                  </Button>
                </Card>
                <Card as="section" stack>
                  <h3>备注</h3>
                  <TextInput
                    multiline
                    name="note"
                    rows={2}
                    aria-label="合同备注"
                    placeholder="选填，记录其他约定"
                    maxLength={500}
                  />
                </Card>
              </FieldStack>
            </SignBody>
          </FormStack>
          {draft && (
            <SignBody>
              <Card as="section" stack>
                <h3>
                  {draft.tenant.name} · {draft.tenant.phone}
                </h3>
                <div>
                  {draft.startDate} 至 {draft.endDate}
                </div>
                <div>
                  {periods[draft.rentCycle]} · 每期
                  {money(draft.rentAmount)} · 押金{' '}
                  {money(draft.roomDepositAmount)}
                </div>
                <div>
                  水表 {draft.initialWaterReading} · 单价{' '}
                  {money(draft.waterUnitPrice)}
                  <br />
                  电表 {draft.initialPowerReading} · 单价{' '}
                  {money(draft.powerUnitPrice)}
                </div>
              </Card>
              <OperationError error={quote.error ?? create.error} />
              {quote.data && (
                <Card as="section" stack>
                  <h3>首期账单预览</h3>
                  <span>
                    截至 {quote.data.periodEnd} · 房租 {money(quote.data.rent)}
                  </span>
                  {draft.fees?.map((f) => (
                    <span key={f.name}>
                      {f.name} {money(f.amount)}
                    </span>
                  ))}
                  {!!quote.data.feeAmount && (
                    <span>附加费合计 {money(quote.data.feeAmount)}</span>
                  )}
                  <span>房租押金 {money(quote.data.roomDepositAmount)}</span>
                  {booking && (
                    <span>已收定金 −{money(quote.data.bookingCredit)}</span>
                  )}
                  <strong>
                    {total < 0 ? '剩余预收' : '首期待收（含押金）'}{' '}
                    {money(Math.abs(total))}
                  </strong>
                </Card>
              )}
            </SignBody>
          )}
        </>
      )}
    </Drawer>
  );
}

export const signDrawerClasses = clsx(
  pickerLayout,
  'tw:[--drawer-width:min(var(--signing-width),100%)]',
  'tw:max-w-full tw:h-[min(var(--signing-height),94dvh)]',
  'tw:overflow-hidden',
  'tw:max-drawer:[--drawer-radius:0] tw:max-drawer:h-dvh',
  'tw:max-drawer:[--drawer-head-top:var(--bar-top)]',
);
export const signFooterClasses = clsx(
  'tw:shrink-0 tw:flex tw:items-center tw:justify-between',
  'tw:bg-surface tw:border-t tw:border-divider',
  'tw:p-[var(--bar-y)_var(--panel-x)_var(--bar-bottom)]',
);
