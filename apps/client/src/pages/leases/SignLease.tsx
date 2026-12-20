import { Steps, Button } from '../../components/ui/Controls';
import { FormDate, FormChoice } from '../../components/ui/FormPanels';
import { FieldPair, Card } from '../../components/ui/Layout';
import { TextInput, AmountInput } from '../../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import { ReadingFields } from '../../components/business/ReadingFields';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  leasesControllerInitialRent,
  feeTypesControllerList,
  type Booking,
  type WorkspaceRoomDto,
  type CreateLeaseDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/business/ActionError';
import { money } from '../../lib/money';

/** 以选中房间所属公寓签约。核对阶段固定提交快照，保留表单供返回修改。 */
export default function SignLease({
  room,
  today,
  onSigned,
  booking,
  contact,
  visitId,
}: {
  room: Pick<WorkspaceRoomDto, 'roomId' | 'roomNo' | 'apartmentId'>;
  booking?: Booking;
  visitId?: string;
  contact?: Pick<Booking, 'contactName' | 'phone'>;
  today: string;
  onSigned?: () => void;
}) {
  const navigate = useNavigate();
  const { scope, can, refresh } = useScope();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CreateLeaseDto>();
  const [start, setStart] = useState(booking?.checkInDate ?? today);
  const [end, setEnd] = useState('');
  const types = useQuery({
    queryKey: [...scope.queryKey, room.apartmentId, 'feeTypes'],
    enabled: open,
    queryFn: async () =>
      (
        await feeTypesControllerList(
          (await scope.enter(room.apartmentId)).request,
        )
      ).data,
  });
  const quote = useQuery({
    queryKey: [...scope.queryKey, room.apartmentId, 'initial', draft],
    enabled: !!draft,
    retry: false,
    queryFn: async () =>
      (
        await leasesControllerInitialRent(
          draft,
          (await scope.enter(room.apartmentId)).request,
        )
      ).data,
  });
  const total =
    [
      quote.data?.rent ?? 0,
      draft?.roomDepositAmount ?? 0,
      ...(draft?.fees ?? []).map((f) => f.amount),
      -(booking?.depositAmount ?? 0),
    ].reduce((sum, n) => sum + Math.round(n * 100), 0) / 100;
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
    const form = new FormData(event.currentTarget);
    const read = (name: string) => (form.get(name) as string).trim();
    setDraft({
      roomId: room.roomId,
      tenant: {
        name: read('name'),
        phone: read('phone'),
        idNumber: read('idNumber') || undefined,
        emergencyContact: read('emergencyContact') || undefined,
      },
      startDate: read('start'),
      endDate: read('end'),
      rentCycle: read('cycle') as CreateLeaseDto['rentCycle'],
      bookingId: booking?.id,
      visitId,
      paymentDay: Number(read('paymentDay')) || undefined,
      note: read('note') || undefined,
      autoRenew: form.has('autoRenew'),
      fees: types.data?.flatMap((t) => {
        const amount = Number(form.get(t.id));
        return amount > 0 ? [{ name: t.name, amount }] : [];
      }),
      rentAmount: Number(read('rent')),
      roomDepositAmount: Number(read('deposit')),
      initialWaterReading: Number(read('water')),
      initialPowerReading: Number(read('power')),
      waterUnitPrice: Number(read('waterPrice')),
      powerUnitPrice: Number(read('powerPrice')),
    });
  }
  if (!open)
    return (
      <Button onClick={() => setOpen(true)}>
        {booking ? '预订转签' : '直接签约'}
      </Button>
    );
  const signed = create.data;
  if (signed)
    return (
      <section className="stack" role="status">
        <h3>签约成功</h3>
        {can(room.apartmentId, 'bill:view') ? (
          <Button
            onClick={() =>
              void navigate('/bills', {
                state: {
                  leaseId: signed.id,
                  apartmentId: room.apartmentId,
                  roomNo: room.roomNo,
                  tenantName: draft.tenant.name,
                },
              })
            }
          >
            查看首期账单
          </Button>
        ) : (
          <Button variant="link" onClick={refresh}>
            返回房源
          </Button>
        )}
      </section>
    );
  return (
    <>
      <Steps labels={['租客与费用', '核对签约']} current={draft ? 1 : 0} />
      <form hidden={Boolean(draft)} onSubmit={review}>
        <div className="stack">
          <h3>租客与租期</h3>
          <label>
            租客姓名
            <TextInput
              name="name"
              defaultValue={contact?.contactName ?? ''}
              required
              pattern=".*\S.*"
            />
          </label>
          <label>
            手机号
            <TextInput
              name="phone"
              defaultValue={contact?.phone ?? ''}
              type="tel"
              required
              pattern="1[3-9][0-9]{9}"
            />
          </label>
          <FieldPair>
            <div className="controlField">
              起租日
              <FormDate
                fieldTitle="起租日"
                name="start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                required
              />
            </div>
            <div className="controlField">
              到期日
              <FormDate
                fieldTitle="到期日"
                name="end"
                type="date"
                min={start}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                required
              />
            </div>
          </FieldPair>
          <div className="line">
            {[3, 6, 12, 24].map((n) => (
              <Button
                variant="link"
                key={n}
                type="button"
                disabled={!start}
                onClick={() => {
                  const date = new Date(start);
                  const last = new Date(
                    Date.UTC(
                      date.getUTCFullYear(),
                      date.getUTCMonth() + n + 1,
                      0,
                    ),
                  );
                  date.setUTCMonth(
                    date.getUTCMonth() + n,
                    Math.min(last.getUTCDate(), date.getUTCDate() - 1),
                  );
                  setEnd(date.toISOString().slice(0, 10));
                }}
              >
                {n} 个月
              </Button>
            ))}
          </div>
          <label>
            证件号码
            <TextInput name="idNumber" />
          </label>
          <label>
            紧急联系人
            <TextInput name="emergencyContact" />
          </label>
          <h3>每期费用与交接</h3>
          <FieldPair>
            <div className="controlField">
              付款周期
              <FormChoice fieldTitle="付款周期" name="cycle">
                <option value="MONTHLY">月付</option>
                <option value="QUARTERLY">季付</option>
                <option value="YEARLY">年付</option>
              </FormChoice>
            </div>
            <label>
              付款日
              <TextInput
                name="paymentDay"
                type="number"
                min="1"
                max="31"
                placeholder="默认起租日"
              />
            </label>
          </FieldPair>
          <label className="check">
            <input type="checkbox" name="autoRenew" />
            到期自动续租
          </label>
          <label>
            合同备注
            <TextInput name="note" />
          </label>
          <ActionError error={types.error} />
          {types.data?.map((t) => (
            <label key={t.id}>
              {t.name}（元 / 期）
              <TextInput name={t.id} type="number" step=".01" min="0" />
            </label>
          ))}
          <FieldPair>
            {[
              ['rent', '整期租金（元）'],
              ['deposit', '押金（元）'],
              ['waterPrice', '水费单价'],
              ['powerPrice', '电费单价'],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <AmountInput
                  name={name}
                  type="number"
                  min={name === 'rent' || name.endsWith('Price') ? 0.01 : 0}
                  step="0.01"
                  required
                />
              </label>
            ))}
          </FieldPair>
          <ReadingFields water="water" power="power" suffix="底数" />
          <Button type="submit" disabled={types.isPending || !!types.error}>
            核对签约
          </Button>
        </div>
      </form>
      {draft && (
        <section className="stack">
          <h3>
            {draft.tenant.name} · {draft.tenant.phone}
          </h3>
          <div>
            {draft.startDate} 至 {draft.endDate}
          </div>
          <div>
            {
              { MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' }[
                draft.rentCycle
              ]
            }{' '}
            {money(draft.rentAmount)} · 押金 {money(draft.roomDepositAmount)}
          </div>
          <div>
            水表 {draft.initialWaterReading} · 单价{' '}
            {money(draft.waterUnitPrice)}
            <br />
            电表 {draft.initialPowerReading} · 单价{' '}
            {money(draft.powerUnitPrice)}
          </div>
          <ActionError error={quote.error ?? create.error} />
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
              <span>押金 {money(draft.roomDepositAmount)}</span>
              {booking && (
                <span>已收定金 −{money(booking.depositAmount ?? 0)}</span>
              )}
              <strong>
                {total < 0 ? '剩余预收' : '首期待收'} {money(Math.abs(total))}
              </strong>
              <small>补录往期租约时，以实际生成的各期账单为准。</small>
            </Card>
          )}
          <Button
            disabled={
              !quote.data ||
              quote.isFetching ||
              !!quote.error ||
              create.isPending ||
              create.isError
            }
            onClick={() => create.mutate(draft)}
          >
            确认签约
          </Button>
          <Button
            variant="link"
            disabled={create.isPending}
            onClick={() => {
              create.reset();
              setDraft(undefined);
            }}
          >
            返回修改
          </Button>
        </section>
      )}
    </>
  );
}
