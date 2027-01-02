import type { RoomReselection } from './useRecruitSelection';
import { read } from '@rental-hub/frontend/read';
import { clsx } from 'clsx';
import {
  ApiError,
  feeTypesControllerList,
  leasesControllerCreate,
  leasesControllerInitialRent,
  roomsControllerGetById,
  type Booking,
  type CreateLeaseDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { UtilityRates } from '../../components/business/UtilityRates';
import { ContactFields } from '../../components/business/ContactFields';
import { pickerLayout } from '../../styles/drawerLayouts';
import { useScope } from '../../auth/useScope';
import {
  Notice,
  OperationError,
  ReadingFields,
} from '../../components/business';
import {
  useSuccess,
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
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { LeaseDrawer } from './LeaseDrawer';
import { MonthlyFees } from './MonthlyFees';
import { SignBody } from './SignBody';
import { signingSteps, termEnd } from './signingTerms';
import { roomCaption } from '../../components/business/Picker/roomSelection';
import { SelectedRoom } from './SelectedRoom';

/** 以选中房间所属公寓签约。核对阶段固定提交快照，保留表单供返回修改。 */
export default function SignLease({
  room,
  today,
  closeSigned,
  onClose,
  onBack,
  reselect,
  onEdit,
  booking,
  contact,
  visitId,
}: {
  room: WorkspaceRoomDto;
  onClose: () => void;
  onBack: () => void;
  reselect?: RoomReselection;
  onEdit: () => void;
  booking?: Booking;
  visitId?: string;
  contact?: Pick<Booking, 'contactName' | 'phone'>;
  today: string;
  closeSigned: () => void;
}) {
  const { scope, can, label } = useScope();
  const selectedRoom = roomCaption(
    label(room.apartmentId, room.apartmentName),
    room,
  );
  const [cycle, setCycle] = useState<CreateLeaseDto['rentCycle']>('MONTHLY');
  const periods = { MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' };
  const months = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[cycle];
  const [fees, showFees] = useState(false);

  const [start, setStart] = useState(booking?.checkInDate ?? today);
  const [term, setTerm] = useState('12');
  const end = termEnd(start, Number(term));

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
  const client = useQueryClient();
  const success = useSuccess();
  const create = useMutation({
    onSuccess: (lease) => {
      success('签约成功');
      void client.invalidateQueries({ queryKey: ['operating'] });
      if (!lease || !can(room.apartmentId, 'lease:view')) closeSigned();
    },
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
    quote.mutate({
      roomId: room.roomId,
      tenant: {
        name: read(form, 'name') || null,
        phone: read(form, 'phone') || null,
      },
      startDate: read(form, 'start'),
      endDate: end,
      rentCycle: cycle,
      bookingId: booking?.id,
      visitId,
      visitPhone: visitId ? (contact?.phone ?? undefined) : undefined,
      paymentDay: Number(read(form, 'paymentDay')) || undefined,
      note: read(form, 'note') || undefined,
      autoRenew: form.has('autoRenew'),
      fees: extras.map((key) => ({
        name: read(form, 'fee-' + key),
        amount:
          (Math.round(Number(read(form, 'amount-' + key)) * 100) * months) /
          100,
      })),
      rentAmount: (Math.round(Number(read(form, 'rent')) * 100) * months) / 100,
      roomDepositAmount: Number(read(form, 'deposit')),
      initialWaterReading: Number(read(form, 'water')),
      initialPowerReading: Number(read(form, 'power')),
      waterUnitPrice: Number(read(form, 'waterPrice')),
      powerUnitPrice: Number(read(form, 'powerPrice')),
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
  if (create.isSuccess && create.data && can(room.apartmentId, 'lease:view'))
    return (
      <LeaseDrawer
        apartmentId={room.apartmentId}
        leaseId={create.data.id}
        today={today}
        back={closeSigned}
        close={closeSigned}
      />
    );
  return (
    <Drawer
      size="large"
      busy={quote.isPending || create.isPending}
      bodyClassName="tw:flex tw:flex-col tw:flex-1"
      title="创建租约"
      className={signDrawerClasses}
      headerExtra={
        <Steps items={signingSteps} current={reselect?.picker ? 0 : step} />
      }
      footerClassName={signFooterClasses}
      grouped
      onBack={reselect?.picker ? onBack : previous}
      onClose={onClose}
      footer={
        !reselect?.picker &&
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
      {reselect?.picker}
      {detail.isLoading ? (
        <small role="status">正在读取房间报价…</small>
      ) : (
        <>
          <FormStack
            id={formId}
            onValidityChange={setValid}
            onEdit={onEdit}
            onChange={reselect?.update}
            hidden={!!draft || !!reselect?.picker}
            className="tw:flex tw:flex-col tw:min-h-0 tw:flex-1 tw:when-hidden:hidden"
            onSubmit={review}
          >
            <SignBody ref={scroll}>
              <SelectedRoom
                title={selectedRoom}
                profile={detail.data}
                change={reselect?.change}
              />
              <FieldStack hidden={fees}>
                <Card as="section" stack>
                  <h3>租客信息</h3>
                  <ContactFields
                    required={false}
                    label="租客姓名"
                    name={
                      contact?.contactName ?? reselect?.contact?.contactName
                    }
                    phone={contact?.phone ?? reselect?.contact?.phone}
                    maxLength={32}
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
                  <Grid columns={2}>{prices.map(priceField)}</Grid>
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
                <UtilityRates
                  waterName="waterPrice"
                  powerName="powerPrice"
                  required
                  water={detail.data?.apartment?.defaultWaterUnitPrice}
                  power={detail.data?.apartment?.defaultPowerUnitPrice}
                />
                <Card as="section" stack>
                  <h3>入住底数</h3>
                  <ReadingFields water="water" power="power" suffix="底数" />
                  <small>读数可为 0，作为入住后的计费起点。</small>
                </Card>
                <MonthlyFees
                  rows={extras.map((key) => ({
                    key,
                    nameField: 'fee-' + key,
                    amountField: 'amount-' + key,
                  }))}
                  options={types.data ?? []}
                  remove={(key) => {
                    onEdit();
                    changeExtras(extras.filter((v) => v !== key));
                  }}
                  hint="合同内附加费按月填写，选择月度费用后带入默认单价，可修改金额。"
                >
                  {types.error && (
                    <Notice
                      error={types.error}
                      busy={types.isFetching}
                      retry={() => void types.refetch()}
                    />
                  )}
                  <Button
                    appearance="soft"
                    icon="Add"
                    disabled={
                      !types.data?.length ||
                      extras.length >= Math.min(20, types.data.length)
                    }
                    onClick={() => {
                      onEdit();
                      changeExtras([...extras, crypto.randomUUID()]);
                    }}
                  >
                    添加费用
                  </Button>
                </MonthlyFees>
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
              <SelectedRoom title={selectedRoom} profile={detail.data} />
              <Card as="section" stack>
                <h3>
                  {draft.tenant?.name ?? '租客姓名未填写'}
                  {draft.tenant?.phone && ' · ' + draft.tenant.phone}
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
              {quote.error instanceof ApiError && quote.error.status === 400 ? (
                <Notice message={quote.error.message} />
              ) : (
                <OperationError error={quote.error ?? create.error} />
              )}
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
  'tw:max-w-full',
  'tw:overflow-hidden',
  'tw:max-drawer:[--drawer-radius:0]',
  'tw:max-drawer:[--drawer-head-top:var(--bar-top)]',
);
export const signFooterClasses = clsx(
  'tw:shrink-0 tw:flex tw:items-center tw:justify-between',
  'tw:bg-surface tw:border-t tw:border-divider',
  'tw:p-[var(--bar-y)_var(--panel-x)_var(--bar-bottom)]',
);
