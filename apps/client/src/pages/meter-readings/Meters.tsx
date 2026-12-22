import {
  billsControllerFailures,
  meterReadingsControllerCorrect,
  meterReadingsControllerList,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Amount, OperatingAction, Reason } from '../../components/business';
import { Card, Disclosure, Segments, TextInput } from '../../components/ui';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import { read } from '../../lib/operations';
import { FailureRows } from './FailureRows';
import { MeterPicker } from './MeterPicker';
/** 抄表与更正分别按任务月、原记录主键提交。 */
export function Meters() {
  const { can } = useScope();
  const [params, setParams] = useSearchParams();
  const view = params.get('view');
  const tab =
    view === 'failures'
      ? '出账异常'
      : view === 'history'
        ? '记录复核'
        : '水电抄表';
  const apt = params.get('apt');
  const room = apt ? params.get('room') : null;
  const [month, filter] = useState(params.get('month') ?? '');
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
          }}
        />
      )}
      {tab === '水电抄表' ? (
        <MeterPicker initial={params.get('apt') ?? ''} />
      ) : tab === '记录复核' ? (
        <PortfolioRows
          apt={apt}
          queryKey={['meters', month, room]}
          paged
          load={async (r, page, pageSize) =>
            (
              await meterReadingsControllerList(
                {
                  page,
                  pageSize,
                  meterScope: 'ROOM',
                  roomId: room ?? undefined,
                  startMonth: month || undefined,
                  endMonth: month || undefined,
                },
                r,
              )
            ).data
          }
          compare={(a, b) =>
            b.month.localeCompare(a.month) ||
            b.createdAt.localeCompare(a.createdAt) ||
            b.id.localeCompare(a.id)
          }
        >
          {(id, m, apartment) => (
            <Card key={m.id}>
              <small>{apartment}</small>
              <strong>
                {m.roomNo} · {m.month} ·{' '}
                {m.meterType === 'WATER' ? '水表' : '电表'} {m.value}
              </strong>
              {m.transition && (
                <p>
                  {m.transition.kind === 'RESET' ? '回零' : '换表'} ·{' '}
                  {m.transition.oldFinalValue} → {m.transition.newInitialValue}{' '}
                  · {m.transition.reason}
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
          )}
        </PortfolioRows>
      ) : (
        <PortfolioRows
          apt={apt}
          queryKey={['billFailures']}
          load={async (r) => {
            const { data } = await billsControllerFailures(r);
            return { items: data, total: data.length };
          }}
          compare={(a, b) => b.throughDate.localeCompare(a.throughDate)}
        >
          {(id, item) => <FailureRows id={id} rows={[item]} />}
        </PortfolioRows>
      )}
    </>
  );
}
