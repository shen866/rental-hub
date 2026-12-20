import { useState, type FormEvent } from 'react';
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
import ActionError from '../../components/ActionError';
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
      <button className="primary" onClick={() => setOpen(true)}>
        {booking ? '预订转签' : '直接签约'}
      </button>
    );
  const signed = create.data;
  if (signed)
    return (
      <section className="stack" role="status">
        <h3>签约成功</h3>
        {can(room.apartmentId, 'bill:view') ? (
          <button
            className="primary"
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
          </button>
        ) : (
          <button onClick={refresh}>返回房源</button>
        )}
      </section>
    );
  return (
    <>
      <form hidden={Boolean(draft)} onSubmit={review}>
        <div className="stack">
          <h3>租客与租期</h3>
          <label>
            租客姓名
            <input
              name="name"
              defaultValue={contact?.contactName ?? ''}
              required
              pattern=".*\S.*"
            />
          </label>
          <label>
            手机号
            <input
              name="phone"
              defaultValue={contact?.phone ?? ''}
              type="tel"
              required
              pattern="1[3-9][0-9]{9}"
            />
          </label>
          <div className="pair">
            <label>
              起租日
              <input
                name="start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                required
              />
            </label>
            <label>
              到期日
              <input
                name="end"
                type="date"
                min={start}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                required
              />
            </label>
          </div>
          <div className="line">
            {[3, 6, 12, 24].map((n) => (
              <button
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
              </button>
            ))}
          </div>
          <label>
            证件号码
            <input name="idNumber" />
          </label>
          <label>
            紧急联系人
            <input name="emergencyContact" />
          </label>
          <h3>每期费用与交接</h3>
          <div className="pair">
            <label>
              付款周期
              <select name="cycle">
                <option value="MONTHLY">月付</option>
                <option value="QUARTERLY">季付</option>
                <option value="YEARLY">年付</option>
              </select>
            </label>
            <label>
              付款日
              <input
                name="paymentDay"
                type="number"
                min="1"
                max="31"
                placeholder="默认起租日"
              />
            </label>
          </div>
          <label className="check">
            <input type="checkbox" name="autoRenew" />
            到期自动续租
          </label>
          <label>
            合同备注
            <input name="note" />
          </label>
          <ActionError error={types.error} />
          {types.data?.map((t) => (
            <label key={t.id}>
              {t.name}（元 / 期）
              <input name={t.id} type="number" step=".01" min="0" />
            </label>
          ))}
          <div className="pair">
            {[
              ['rent', '整期租金（元）'],
              ['deposit', '押金（元）'],
              ['waterPrice', '水费单价'],
              ['powerPrice', '电费单价'],
              ['water', '水表底数'],
              ['power', '电表底数'],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <input
                  name={name}
                  type="number"
                  min={name === 'rent' || name.endsWith('Price') ? 0.01 : 0}
                  step="0.01"
                  required
                />
              </label>
            ))}
          </div>
          <button
            className="primary"
            disabled={types.isPending || !!types.error}
          >
            核对签约
          </button>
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
            <section className="card stack">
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
            </section>
          )}
          <button
            className="primary"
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
          </button>
          <button
            disabled={create.isPending}
            onClick={() => {
              create.reset();
              setDraft(undefined);
            }}
          >
            返回修改
          </button>
        </section>
      )}
    </>
  );
}
