import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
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
}: {
  room: WorkspaceRoomDto;
  today: string;
  onSigned: () => void;
}) {
  const navigate = useNavigate();
  const { scope, can, refresh } = useScope();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CreateLeaseDto>();
  const create = useMutation({
    onSuccess: onSigned,
    mutationFn: async (data: CreateLeaseDto) => {
      const target = await scope.enter(room.apartmentId);
      return (await leasesControllerCreate(data, target.request)).data;
    },
  });
  /** 只提交本次确认的月付条款与交接读数。 */
  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => (form.get(name) as string).trim();
    setDraft({
      roomId: room.roomId,
      tenant: { name: read('name'), phone: read('phone') },
      startDate: read('start'),
      endDate: read('end'),
      rentCycle: 'MONTHLY',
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
        直接签约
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
            <input name="name" required pattern=".*\S.*" />
          </label>
          <label>
            手机号
            <input name="phone" type="tel" required pattern="1[3-9][0-9]{9}" />
          </label>
          <div className="pair">
            <label>
              起租日
              <input name="start" type="date" defaultValue={today} required />
            </label>
            <label>
              到期日
              <input name="end" type="date" required />
            </label>
          </div>
          <h3>月付费用与交接</h3>
          <div className="pair">
            {[
              ['rent', '月租（元）'],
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
                  min={name === 'rent' ? 1 : 0}
                  step="0.01"
                  required
                />
              </label>
            ))}
          </div>
          <button className="primary">核对签约</button>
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
            月租 {money(draft.rentAmount)} · 押金{' '}
            {money(draft.roomDepositAmount)}
          </div>
          <div>
            水表 {draft.initialWaterReading} · 单价{' '}
            {money(draft.waterUnitPrice)}
            <br />
            电表 {draft.initialPowerReading} · 单价{' '}
            {money(draft.powerUnitPrice)}
          </div>
          <ActionError error={create.error} />
          <button
            className="primary"
            disabled={create.isPending || create.isError}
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
