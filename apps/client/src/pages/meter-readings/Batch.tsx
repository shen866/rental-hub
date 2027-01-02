import {
  meterReadingsControllerRecord,
  meterReadingsControllerRecordBatch,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { OperationError } from '../../components/business';
import {
  Button,
  Card,
  DrawerFooter,
  FieldStack,
  FormStack,
  Grid,
  useDrawerBusy,
  useSuccess,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Reading } from './Reading';
import { toBatchReading, linkReadings } from './batchReadings';

/** 按公寓分组，分批最多 100 条。未知结果需查记录，只有明确失败的行可重新提交。 */
export function Batch({
  skip,
  single = false,
  rows,
  back,
  complete,
  hidden,
}: {
  skip?: (unknownResult: boolean) => void;
  single?: boolean;
  rows: MeterReadingTaskDto[];
  back?: () => void;
  complete?: () => void;
  hidden?: boolean;
}) {
  const { scope, can, label } = useScope();
  const success = useSuccess();
  const client = useQueryClient();

  const [initialRows] = useState(rows);
  const selected = back ? rows : initialRows;
  const links = linkReadings(selected);
  const sources = new Set(links.values());
  const [inputs, update] = useState<Record<string, number | null>>({});
  const tasks = selected.map((t) => ({
    ...t,
    previousWaterValue:
      t.previousWaterValue ?? inputs[links.get(t.taskId + 'w') ?? ''] ?? null,
    previousPowerValue:
      t.previousPowerValue ?? inputs[links.get(t.taskId + 'p') ?? ''] ?? null,
  }));
  const [outcome, report] = useState<
    Record<string, { done: boolean; success: boolean; note: string }>
  >({});
  const pending = tasks.filter((t) => !outcome[t.taskId]?.done);
  const batch = useMutation({
    mutationFn: async (form: FormData) => {
      if (single) {
        const task = pending[0];
        const reading = toBatchReading(form, task);
        await meterReadingsControllerRecord(
          reading,
          (await scope.enter(task.apartmentId)).request,
        );
        return true;
      }
      let allSucceeded = Object.values(outcome).every(
        (row) => !row.done || row.success,
      );
      for (const [id, group] of Map.groupBy(
        pending.toSorted((a, b) => a.month.localeCompare(b.month)),
        (t) => t.apartmentId,
      )) {
        for (let i = 0; i < group.length; i += 100) {
          const chunk = group.slice(i, i + 100);
          const readings = chunk.map((t) => {
            const reading = toBatchReading(form, t);
            if (reading.waterValue == null || reading.powerValue == null)
              throw new Error('批量抄表需填写水电两项读数');
            return {
              ...reading,
              waterValue: reading.waterValue,
              powerValue: reading.powerValue,
            };
          });
          const next: typeof outcome = {};
          try {
            const { data } = await meterReadingsControllerRecordBatch(
              { readings },
              (await scope.enter(id)).request,
            );
            chunk.forEach(({ taskId }, j) => {
              const result = data[j];
              if (!result?.success) allSucceeded = false;
              next[taskId] = {
                success: !!result?.success,
                done: result?.success !== false,
                note: result?.success
                  ? '已录入'
                  : (result?.error ?? '结果未知，请先核对记录'),
              };
            });
          } catch (error) {
            for (const t of chunk)
              next[t.taskId] = {
                done: true,
                success: false,
                note: '结果未知，请先核对记录',
              };
            report((old) => ({ ...old, ...next }));
            throw error;
          }
          report((old) => ({ ...old, ...next }));
        }
      }
      return allSucceeded;
    },
    onSuccess(allSucceeded) {
      if (allSucceeded && complete) {
        success('抄表成功');
        complete();
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: scope.queryKey }),
  });
  useDrawerBusy(batch.isPending);
  /** 回退后可能新增下一期任务，保留刚才录入的示数作为下限。 */
  function returnToRooms(form: HTMLFormElement) {
    const data = new FormData(form);
    const snapshot: Record<string, number | null> = {};
    for (const task of selected) {
      for (const suffix of ['w', 'p']) {
        const name = task.taskId + suffix;
        const value = read(data, name);
        if (value) snapshot[name] = Number(value);
      }
    }
    update(snapshot);
    back?.();
  }
  const canGoBack = back && !Object.keys(outcome).length;
  function clearReadingError(key: string) {
    const row = outcome[key];
    if (!row?.note || row.done) return;
    // 保留已提交标记，避免重选房间时丢失本批结果。
    report((old) => ({ ...old, [key]: { ...row, note: '' } }));
  }
  function updateLinkedReading(event: FormEvent<HTMLFormElement>) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !sources.has(input.name))
      return;
    const value = input.valueAsNumber;
    update((old) => ({
      ...old,
      [input.name]: Number.isFinite(value) ? value : null,
    }));
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (hidden || batch.isPending || !pending.length) return;
    batch.mutate(new FormData(e.currentTarget));
  }
  return (
    <FormStack
      step
      hidden={hidden}
      onInput={updateLinkedReading}
      onSubmit={submit}
    >
      {!single && (
        <div className="tw:flex tw:items-center tw:justify-between tw:gap-md">
          <h3 className="tw:m-0 tw:text-heading tw:font-semibold">本次抄表</h3>
          <span className="tw:text-caption tw:text-secondary tw:tabular-nums">
            共 {tasks.length} 项
          </span>
        </div>
      )}
      <FieldStack
        variant={single ? 'compact' : 'stack'}
        disabled={batch.isPending}
      >
        <Grid>
          {tasks.map((t) => {
            const key = t.taskId;
            return (
              <Card
                stack={!single}
                key={key}
                className={
                  single
                    ? 'tw:grid tw:grid-cols-1 tw:gap-sm tw:tabular-nums tw:[--card-y:var(--sm)]'
                    : 'tw:self-start tw:tabular-nums'
                }
              >
                <div className="tw:flex tw:items-end tw:justify-between tw:gap-md">
                  <div className="tw:min-w-0 tw:grid tw:gap-xs tw:wrap-anywhere">
                    <span className="tw:text-caption tw:text-secondary">
                      {label(t.apartmentId, t.apartmentName)}
                    </span>
                    <strong className="tw:text-total tw:leading-tight">
                      {t.roomNo}
                    </strong>
                  </div>
                  <div className="tw:grid tw:gap-xs tw:text-right tw:shrink-0">
                    <span className="tw:text-caption tw:text-secondary">
                      应抄月份
                    </span>
                    <span className="tw:text-body-size tw:font-medium">
                      {t.month}
                    </span>
                  </div>
                </div>
                {outcome[key]?.note && (
                  <span
                    role="status"
                    className={
                      outcome[key].success
                        ? 'tw:text-success-fg tw:text-label'
                        : 'tw:text-error-fg tw:text-label'
                    }
                  >
                    {outcome[key].note}
                  </span>
                )}
                <FieldStack variant="plain" disabled={outcome[key]?.done}>
                  <Reading
                    single={single}
                    task={t}
                    onEdit={() => clearReadingError(key)}
                    allow={can(t.apartmentId, 'meter:transition_confirm')}
                  />
                </FieldStack>
              </Card>
            );
          })}
        </Grid>
        {pending.length > 0 && (
          <small className="tw:text-caption tw:text-secondary tw:leading-relaxed">
            {single
              ? '可先抄一项，另一项留空待补。零用量请填上期读数。'
              : '提交后将按应抄月份登记读数，实际出账金额以账单为准。'}
          </small>
        )}
      </FieldStack>
      <OperationError error={batch.error} />
      {(pending.length > 0 || skip) && (
        <DrawerFooter>
          <Grid columns={canGoBack || (skip && pending.length) ? 2 : 1}>
            {canGoBack && (
              <Button
                disabled={batch.isPending}
                type="button"
                appearance="soft"
                onClick={(event) => returnToRooms(event.currentTarget.form)}
              >
                {single ? '重选房间' : '上一步'}
              </Button>
            )}
            {skip && (
              <Button
                type="button"
                appearance="soft"
                disabled={batch.isPending}
                onClick={() => skip(!pending.length)}
              >
                {pending.length ? '跳过' : '标记待核对并继续'}
              </Button>
            )}
            {pending.length > 0 && (
              <Button type="submit" disabled={batch.isPending}>
                {batch.isPending
                  ? '提交中…'
                  : skip
                    ? '保存并下一项'
                    : single
                      ? '确认抄表'
                      : '确认提交 ' + pending.length + ' 项'}
              </Button>
            )}
          </Grid>
        </DrawerFooter>
      )}
    </FormStack>
  );
}
