import { Incidental } from '../bills/Details';
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  leasesControllerGetById,
  leasesControllerRenew,
  leasesControllerVoid,
  checkoutsControllerList,
  checkoutsControllerVoid,
  tenantsControllerUpdate,
  leaseContractsControllerUpload,
  leaseContractsControllerRemove,
  readAuthenticatedFile,
  getLeaseContractsControllerGetFileUrl,
  moveInControllerList,
  moveInControllerRecord,
  type LeaseRowDto,
} from '@rental-hub/api-client';
import ActionError from '../../components/ActionError';
import Notice from '../../components/Notice';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import Transfer from './Transfer';

/** 仅在当前公寓会话中读取附件，退出详情或切图时释放临时地址。 */
function Photo({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const src = URL.createObjectURL(blob);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [blob]);
  return url ? (
    <img style={{ maxWidth: '100%' }} alt="合同照片" src={url} />
  ) : null;
}
/** 租客、合同与交接记录始终来自同一个公寓和租约。每次写入后重新取详情。 */
export default function LeaseDetails({
  row,
  today,
}: {
  row: LeaseRowDto;
  today: string;
}) {
  const { scope, can, refresh } = useScope();
  const { apartmentId, id } = row;
  const manage = can(apartmentId, 'lease:manage');
  const [tab, setTab] = useState('合同');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [...scope.queryKey, apartmentId, 'detail', id, page],
    queryFn: async () => {
      const { request } = await scope.enter(apartmentId);
      const { data: lease } = await leasesControllerGetById(id, request);
      if (!lease) throw Error('未找到合同');
      const { data: moves } = await moveInControllerList(id, request);
      const { data: records } = await checkoutsControllerList(
        { leaseId: id, page, pageSize: 10 },
        request,
      );
      return { lease, moves, records };
    },
  });
  const write = useMutation({
    mutationFn: async (action: (request: RequestInit) => Promise<unknown>) => {
      await action((await scope.enter(apartmentId)).request);
    },
    onSuccess: async () => {
      await query.refetch();
    },
  });
  const photo = useMutation({
    mutationFn: async (fileId: string) =>
      readAuthenticatedFile(
        getLeaseContractsControllerGetFileUrl(id, fileId),
        (blob) => Promise.resolve(blob),
        undefined,
        (await scope.enter(apartmentId)).request,
      ),
  });
  if (query.error)
    return <Notice error={query.error} retry={() => void query.refetch()} />;
  if (!query.data) return <Notice message="正在读取合同…" />;
  const { lease, moves, records } = query.data;
  const { tenant } = lease;
  const active = lease.canSettle;
  const busy = write.isPending || query.isFetching;
  const renew =
    active &&
    manage &&
    !lease.checkoutPlan &&
    !lease.plannedTransferRoomId &&
    lease.endDate &&
    !lease.hasExpired;
  return (
    <>
      <h3>
        {row.roomNo} · {tenant.name} · {lease.ref}
      </h3>
      <div className="line">
        {[
          '合同',
          '租客',
          '交接记录',
          ...(renew ? ['续租'] : []),
          ...(active &&
          manage &&
          !lease.checkoutPlan &&
          can(apartmentId, 'room:view')
            ? ['换房']
            : []),
        ].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            disabled={busy}
            onClick={() => {
              write.reset();
              photo.reset();
              setTab(t);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <ActionError error={write.error ?? photo.error} />
      {write.isSuccess && <small role="status">已保存</small>}
      {tab === '合同' && (
        <>
          <p>
            {row.startDate} 至 {lease.endDate?.slice(0, 10) ?? '不定期'} ·{' '}
            {lease.autoRenew ? '自动续租' : '不自动续租'}
          </p>
          <strong>
            {
              { MONTHLY: '月付', QUARTERLY: '季付', YEARLY: '年付' }[
                lease.rentCycle
              ]
            }{' '}
            {money(lease.rentAmount)} · 付款日 {lease.paymentDay} 日
          </strong>
          <span>
            水费 {money(lease.waterUnitPrice)} · 电费{' '}
            {money(lease.powerUnitPrice)}
          </span>
          {(lease.effectiveFees ?? lease.fees).map((f) => (
            <span key={f.name}>
              {f.name} {money(f.amount)}
            </span>
          ))}
          <p>{lease.note}</p>
          <h3>押金 · 约定 {money(lease.depositAmount)}</h3>
          {lease.deposits.map((d) => (
            <div className="card" key={d.id}>
              已收 {money(d.paidAmount)} · 抵扣 {money(d.deductedAmount)} · 已退{' '}
              {money(d.refundedAmount)}
              {d.transactions?.length > 0 && (
                <details>
                  <summary>押金流水</summary>
                  {d.transactions.map((t) => (
                    <p key={t.id}>
                      {new Date(t.createdAt).toLocaleDateString('zh-CN', {
                        timeZone: 'Asia/Shanghai',
                      })}{' '}
                      ·{' '}
                      {
                        { CHARGE: '收取', REFUND: '退还', DEDUCT: '抵扣' }[
                          t.type
                        ]
                      }{' '}
                      {money(t.amount)} {t.note}
                    </p>
                  ))}
                </details>
              )}
            </div>
          ))}
          {active &&
            can(apartmentId, 'bill:manage') &&
            can(apartmentId, 'payment:collect') && (
              <details>
                <summary>临时收费</summary>
                <Incidental id={apartmentId} item={id} />
              </details>
            )}
          <h3>租客合同照片</h3>
          {lease.contracts
            .filter((c) => c.side === 'TENANT')
            .map((file) => (
              <div className="line" key={file.id}>
                <button
                  disabled={photo.isPending}
                  onClick={() => photo.mutate(file.id)}
                >
                  {file.originalName}
                </button>
                {can(apartmentId, 'contract_photo:delete') && (
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('删除这张合同照片？')) {
                        photo.reset();
                        write.mutate((req) =>
                          leaseContractsControllerRemove(id, file.id, req),
                        );
                      }
                    }}
                  >
                    删除照片
                  </button>
                )}
              </div>
            ))}
          {photo.data && <Photo blob={photo.data} />}
          {manage && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                const file = new FormData(e.currentTarget).get('file') as File;
                write.mutate((req) =>
                  leaseContractsControllerUpload(
                    id,
                    { file },
                    { side: 'TENANT' },
                    req,
                  ),
                );
                e.currentTarget.reset();
              }}
            >
              <input
                aria-label="合同照片"
                type="file"
                required
                accept="image/jpeg,image/png,image/webp"
                name="file"
              />
              <button disabled={busy}>上传合同照片</button>
            </form>
          )}
          {can(apartmentId, 'contract:void') && lease.canVoid && (
            <button
              className="danger"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm('确认作废本合同？有关联收付时需先核对资金。')
                )
                  write.mutate((req) => leasesControllerVoid(id, req), {
                    onSuccess: refresh,
                  });
              }}
            >
              作废合同
            </button>
          )}
        </>
      )}
      {tab === '租客' && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const read = (k: string) => (form.get(k) as string).trim();
            write.mutate((req) =>
              tenantsControllerUpdate(
                tenant.id,
                {
                  name: read('name'),
                  phone: read('phone'),
                  idNumber: read('idNumber') || null,
                  emergencyContact: read('emergencyContact') || null,
                  note: read('note') || null,
                },
                req,
              ),
            );
          }}
        >
          {(
            [
              ['name', '姓名'],
              ['phone', '手机号'],
              ['idNumber', '证件号码'],
              ['emergencyContact', '紧急联系人'],
              ['note', '档案备注'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                defaultValue={tenant[key] ?? ''}
                readOnly={!manage}
                required={key === 'name' || key === 'phone'}
              />
            </label>
          ))}
          {manage && <button disabled={busy}>保存租客档案</button>}
        </form>
      )}
      {tab === '交接记录' && (
        <>
          <h3>入住交接</h3>
          {moves.map((m) => (
            <span key={m.receivedAt}>
              {new Date(m.receivedAt).toLocaleString('zh-CN')} · {m.note}
            </span>
          ))}
          {!moves.length &&
            (manage && active && row.startDate <= today ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const note = new FormData(e.currentTarget).get(
                    'note',
                  ) as string;
                  write.mutate((req) =>
                    moveInControllerRecord(id, { note }, req),
                  );
                }}
              >
                <label>
                  钥匙、设施与表底核对
                  <input name="note" maxLength={500} required />
                </label>
                <button disabled={busy}>确认入住交接</button>
              </form>
            ) : (
              <small>暂无入住记录</small>
            ))}
          {lease.plannedTransferDate && (
            <span>
              预约换房 {lease.plannedTransferDate.slice(0, 10)} ·{' '}
              {lease.planNote}
            </span>
          )}
          {lease.transferFromLeaseId && (
            <small>原租约 {lease.transferFromLeaseId}</small>
          )}
          {lease.transferSuccessorId && (
            <small>换入租约 {lease.transferSuccessorId}</small>
          )}
          {lease.checkoutPlan && (
            <span>预约退房 {lease.checkoutPlan.terminateDate}</span>
          )}
          {lease.rentChanges?.map((change) => (
            <div key={change.id}>
              {change.effectiveDate} · {change.reason}{' '}
              {change.cancelledAt ? '（已取消）' : ''}
              {change.endDate && <p>到期日 {change.endDate}</p>}
              {change.rentAmount != null && (
                <p>租金 {money(change.rentAmount)}</p>
              )}
            </div>
          ))}
          {lease.amendments.map((a) => (
            <span key={a.id}>合同变更 · {a.createdAt.slice(0, 10)}</span>
          ))}
          <h3>交接结算单</h3>
          {!records.total && <small>暂无结算</small>}
          {records.items.map((c) => {
            const s = c.settlement;
            return (
              <section key={c.id} className="card stack">
                <strong>
                  {c.terminateDate?.slice(0, 10)} · {c.inspectionNote}
                </strong>
                <span>
                  水表 {c.finalWaterReading} · 电表 {c.finalPowerReading}
                </span>
                {s && (
                  <>
                    <span>
                      租金调整 {money(s.rentAdjustmentAmount)} · 水电{' '}
                      {money(s.utilityAmount)} · 定损 {money(s.damageAmount)}
                    </span>
                    <span>
                      押金抵扣 {money(s.depositAppliedAmount)} · 退还{' '}
                      {money(s.depositReturnedAmount)}
                    </span>
                    {c.extraFees?.map((fee, index) => (
                      <span key={index}>
                        {fee.name} {money(fee.amount)}
                      </span>
                    ))}
                    <strong>结算净额 {money(s.settlementNetAmount)}</strong>
                    {s.voidedAt ? (
                      <span>已作废 · {s.voidReason}</span>
                    ) : (
                      can(apartmentId, 'checkout:void') && (
                        <form
                          className="stack"
                          onSubmit={(e) => {
                            e.preventDefault();
                            const reason = new FormData(e.currentTarget).get(
                              'reason',
                            ) as string;
                            if (
                              window.confirm(
                                '确认作废这笔结算并恢复原业务状态？',
                              )
                            )
                              write.mutate((req) =>
                                checkoutsControllerVoid(c.id, { reason }, req),
                              );
                          }}
                        >
                          <input
                            required
                            name="reason"
                            placeholder="作废原因"
                          />
                          <button className="danger" disabled={busy}>
                            作废结算
                          </button>
                        </form>
                      )
                    )}
                  </>
                )}
              </section>
            );
          })}
          {page > 1 && (
            <button onClick={() => setPage(page - 1)}>上一页</button>
          )}
          {records.total > page * 10 && (
            <button onClick={() => setPage(page + 1)}>下一页</button>
          )}
        </>
      )}
      {tab === '续租' && renew && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            write.mutate(
              (req) =>
                leasesControllerRenew(
                  id,
                  {
                    endDate: form.get('end') as string,
                    rentAmount: Number(form.get('rent')) || undefined,
                    autoRenew: form.has('autoRenew'),
                  },
                  req,
                ),
              { onSuccess: () => setTab('合同') },
            );
          }}
        >
          <small>
            原约至 {lease.endDate.slice(0, 10)}
            。续租按月付，沿用押金和折算后的附加费。
          </small>
          <label>
            续租到期日
            <input
              type="date"
              name="end"
              required
              min={lease.endDate.slice(0, 10)}
            />
          </label>
          <label>
            新月租
            <input
              name="rent"
              type="number"
              min=".01"
              step=".01"
              placeholder="留空沿用原约折算月租"
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              name="autoRenew"
              defaultChecked={lease.autoRenew}
            />
            自动续租
          </label>
          <button disabled={busy}>确认续租</button>
        </form>
      )}
      {tab === '换房' && (
        <Transfer
          lease={lease}
          apartmentId={apartmentId}
          today={today}
          changed={() => void query.refetch()}
        />
      )}
    </>
  );
}
