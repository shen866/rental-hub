import {
  meterReadingsControllerRecordBatch,
  type MeterReadingTaskDto,
  type MeterTransitionDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { useDrawerStep, OperationError } from '../../components/business';
import {
  Button,
  Card,
  FieldStack,
  FormStack,
  Grid,
  useDrawerBusy,
} from '../../components/ui';
import { read } from '../../lib/operations';
import { Reading } from './Reading';

/** 换表和回零必须同时保留前表终值与后表底数。 */
function transition(form: FormData, prefix: string) {
  const kind = read(form, prefix + 'kind') as MeterTransitionDto['kind'];
  return kind
    ? {
        kind,
        oldFinalValue: Number(read(form, prefix + 'old')),
        newInitialValue: Number(read(form, prefix + 'new')),
        reason: read(form, prefix + 'reason'),
      }
    : undefined;
}

type Task = MeterReadingTaskDto;
/** 从核对前的表单快照读取对应月份水电数据。 */
function values(form: FormData, { taskId, roomId, leaseId, month }: Task) {
  return {
    roomId,
    leaseId,
    month,
    waterValue: Number(read(form, taskId + 'w')),
    powerValue: Number(read(form, taskId + 'p')),
    waterTransition: transition(form, taskId + 'w'),
    powerTransition: transition(form, taskId + 'p'),
  };
}
/** 用量按换表前后两段计算，缺底数时不估算。 */
function review(
  previous: number | null,
  current: number,
  change?: MeterTransitionDto,
) {
  const delta =
    previous == null
      ? null
      : change
        ? change.oldFinalValue - previous + current - change.newInitialValue
        : current - previous;
  const note = change
    ? (change.kind === 'RESET' ? '回零' : '换表') +
      ' ' +
      change.oldFinalValue +
      ' → ' +
      change.newInitialValue +
      ' · ' +
      change.reason
    : '';
  return [
    note,
    delta == null
      ? '无上期读数'
      : delta < 0
        ? '读数倒退，请复核'
        : '用量 ' + Number(delta.toFixed(4)),
  ]
    .filter(Boolean)
    .join(' · ');
}
/** 按公寓分组，分批最多 100 条。未知结果需查记录，只有明确失败的行可重新提交。 */
export function Batch({ rows, back }: { rows: Task[]; back?: () => void }) {
  const { scope, can, label } = useScope();
  const client = useQueryClient();

  const [tasks] = useState(rows);
  const [draft, set] = useState<FormData>();
  useDrawerStep(draft ? 2 : undefined);
  const [outcome, report] = useState<
    Record<string, { done: boolean; note: string }>
  >({});
  const pending = tasks.filter((t) => !outcome[t.taskId]?.done);
  const batch = useMutation({
    mutationFn: async (form: FormData) => {
      for (const [id, group] of Map.groupBy(pending, (t) => t.apartmentId)) {
        for (let i = 0; i < group.length; i += 100) {
          const chunk = group.slice(i, i + 100);
          const readings = chunk.map((t) => values(form, t));
          const next: typeof outcome = {};
          try {
            const { data } = await meterReadingsControllerRecordBatch(
              { readings },
              (await scope.enter(id)).request,
            );
            chunk.forEach(({ taskId }, j) => {
              const result = data[j];
              next[taskId] = {
                done: result?.success !== false,
                note: result?.success
                  ? '已录入'
                  : (result?.error ?? '结果未知，请先核对记录'),
              };
            });
          } catch (error) {
            for (const t of chunk)
              next[t.taskId] = { done: true, note: '结果未知，请先核对记录' };
            report((old) => ({ ...old, ...next }));
            throw error;
          }
          report((old) => ({ ...old, ...next }));
        }
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: scope.queryKey }),
  });
  useDrawerBusy(batch.isPending);
  return (
    <FormStack
      onSubmit={(e) => {
        e.preventDefault();
        if (batch.isPending) return;
        if (!draft) {
          set(new FormData(e.currentTarget));
        } else batch.mutate(draft);
      }}
    >
      <h3>
        {draft ? '核对出账' : '录入读数'} · {tasks.length} 项
      </h3>
      <FieldStack disabled={batch.isPending}>
        <Grid>
          {tasks.map((t) => {
            const key = t.taskId;
            const row = draft && values(draft, t);
            return (
              <Card stack key={key}>
                <strong>
                  {label(t.apartmentId, t.apartmentName)} · {t.roomNo} ·{' '}
                  {t.month}
                </strong>
                <small>
                  上次水表 {t.previousWaterValue ?? '—'} · 电表{' '}
                  {t.previousPowerValue ?? '—'}
                </small>
                {outcome[key] && (
                  <strong role="status">{outcome[key].note}</strong>
                )}
                {row && (
                  <>
                    <span>
                      水表 {row.waterValue} ·{' '}
                      {review(
                        t.previousWaterValue,
                        row.waterValue,
                        row.waterTransition,
                      )}
                    </span>
                    <span>
                      电表 {row.powerValue} ·{' '}
                      {review(
                        t.previousPowerValue,
                        row.powerValue,
                        row.powerTransition,
                      )}
                    </span>
                  </>
                )}
                <div hidden={!!draft || outcome[key]?.done}>
                  <Reading
                    task={t}
                    allow={can(t.apartmentId, 'meter:transition_confirm')}
                  />
                </div>
              </Card>
            );
          })}
        </Grid>
        {draft && (
          <small>按所属公寓和应抄月份提交，实际出账金额以账单为准。</small>
        )}
        {pending.length > 0 && (
          <>
            {draft ? (
              <Button
                type="button"
                appearance="soft"
                onClick={() => {
                  set(undefined);
                }}
              >
                返回修改
              </Button>
            ) : (
              back &&
              !Object.keys(outcome).length && (
                <Button type="button" appearance="soft" onClick={back}>
                  重新选房
                </Button>
              )
            )}
            <Button type="submit">
              {draft ? '确认提交 ' + pending.length + ' 项' : '核对出账'}
            </Button>
          </>
        )}
      </FieldStack>
      <OperationError error={batch.error} />
    </FormStack>
  );
}
