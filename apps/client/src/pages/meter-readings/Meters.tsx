import {
  billsControllerFailures,
  meterReadingsControllerCorrect,
  meterReadingsControllerList,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import {
  Amount,
  Notice,
  OperatingAction,
  Reason,
} from '../../components/business';
import {
  Card,
  Disclosure,
  Pager,
  Segments,
  TextInput,
} from '../../components/ui';
import { read, useRead } from '../../lib/operations';
import { FailureRows } from './FailureRows';
import { MeterPicker } from './MeterPicker';
/** 抄表与更正分别按任务月、原记录主键提交。 */
export function Meters({ id }: { id: string }) {
  const { can } = useScope();
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const tab =
    view === 'failures'
      ? '出账异常'
      : view === 'history'
        ? '记录复核'
        : '水电抄表';
  const [page, go] = useState(1);

  const [month, filter] = useState(params.get('month') ?? '');
  const history = useRead(
    id,
    ['meters', page, month, params.get('room')],
    (r) =>
      meterReadingsControllerList(
        {
          page,
          pageSize: 20,
          meterScope: 'ROOM',
          roomId: params.get('room') ?? undefined,
          startMonth: month || undefined,
          endMonth: month || undefined,
        },
        r,
      ),
    tab === '记录复核',
  );
  const failures = useRead(
    id,
    ['billFailures'],
    billsControllerFailures,
    tab === '出账异常',
  );
  const active = tab === '记录复核' ? history : failures;
  return (
    <>
      <Segments
        label="抄表视图"
        items={(['水电抄表', '记录复核', '出账异常'] as const).map((value) => ({
          value,
          label: value,
        }))}
        value={tab}
        onChange={(v) => {
          go(1);
          const next = new URLSearchParams(params);
          if (v === '出账异常') next.set('view', 'failures');
          else if (v === '记录复核') next.set('view', 'history');
          else next.delete('view');
          setParams(next, { replace: true });
        }}
      />
      {tab === '记录复核' && (
        <TextInput
          label="抄表月"
          type="month"
          value={month}
          onChange={(e) => {
            filter(e.target.value);
            go(1);
          }}
        />
      )}
      {tab === '水电抄表' ? (
        <MeterPicker initial={params.get('apt') ?? ''} />
      ) : active.error ? (
        <Notice
          error={active.error}
          busy={active.isFetching}
          retry={() => void active.refetch()}
        />
      ) : active.isPending ? (
        <Notice message="读取中…" />
      ) : tab === '记录复核' ? (
        history.data.items.map((m) => (
          <Card key={m.id}>
            <strong>
              {m.roomNo} · {m.month} ·{' '}
              {m.meterType === 'WATER' ? '水表' : '电表'} {m.value}
            </strong>
            {m.transition && (
              <p>
                {m.transition.kind === 'RESET' ? '回零' : '换表'} ·{' '}
                {m.transition.oldFinalValue} → {m.transition.newInitialValue} ·{' '}
                {m.transition.reason}
              </p>
            )}
            <p>{m.correctionNote ?? m.note}</p>
            {can(id, 'bill:adjust') && (
              <Disclosure summary="更正读数">
                <OperatingAction
                  id={id}
                  title="确认更正"
                  run={(f, r) =>
                    meterReadingsControllerCorrect(
                      m.id,
                      {
                        value: Number(read(f, 'amount')),
                        reason: read(f, 'reason'),
                      },
                      r,
                    )
                  }
                >
                  <Amount label="正确示数" defaultValue={m.value} min={0} />
                  <Reason />
                </OperatingAction>
              </Disclosure>
            )}
          </Card>
        ))
      ) : (
        <FailureRows id={id} rows={failures.data} />
      )}
      {tab === '记录复核' && history.data && (
        <Pager total={history.data.total} page={page} onPageChange={go} />
      )}
    </>
  );
}
