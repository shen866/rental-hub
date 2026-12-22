import { clsx } from 'clsx';
import {
  leasesControllerList,
  meterReadingsControllerListTasks,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, Picker, TaskDrawer, toggle } from '../../components/business';
import { Button, Grid } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import { Batch } from './Batch';
import styles from './MeterPicker.module.css';

/** 待抄月份独立选择，切换公寓或楼层不丢失其他分组的选择。 */
export function MeterPicker({
  initial,
  close,
}: {
  initial: string;
  close?: () => void;
}) {
  const navigate = useNavigate();
  const { scope, can, label, refresh } = useScope();
  const [mode, choose] = useState<'抄表' | '批量抄表'>('抄表');
  const [selection, select] = useState<string[]>([]);
  const [tasks, start] = useState<MeterReadingTaskDto[]>();
  const queries = useQueries({
    queries: scope.apartments
      .filter((a) => can(a.apartmentId, 'bill:view'))
      .map(({ apartmentId: id, name }) => ({
        queryKey: [...scope.queryKey, id, 'meterCandidates'],
        queryFn: async () => {
          const { request } = await scope.enter(id);
          const rows = await allPages((page, pageSize) =>
            meterReadingsControllerListTasks(
              { page, pageSize, upcomingDays: 30 },
              request,
            ),
          );
          const leases =
            rows.length && can(id, 'lease:view')
              ? await allPages((page, pageSize) =>
                  leasesControllerList(
                    { page, pageSize, activity: 'OCCUPIED' },
                    request,
                  ),
                )
              : [];
          const names = new Map(leases.map((l) => [l.id, l.tenant?.name]));
          const counts = new Map<string, number>();
          for (const t of rows)
            counts.set(t.roomId, (counts.get(t.roomId) ?? 0) + 1);
          return rows.map((task) => ({
            task,
            id: id + ':' + task.taskId,
            apartmentId: id,
            apartment: label(id, name),
            no: task.roomNo,
            person: names.get(task.leaseId),
            disabled: !can(id, 'meter:record'),
            hint: !can(id, 'meter:record')
              ? '只读'
              : (counts.get(task.roomId) ?? 0) > 1
                ? task.month
                : {
                    MISSING_INITIAL: '缺底数',
                    OVERDUE: '逾期',
                    INVALID: '异常',
                    PENDING: '',
                    READ: '已抄',
                  }[task.readingStatus],
            floor: String(task.floor ?? '未分层'),
          }));
        },
      })),
  });
  const items = queries.flatMap((q) => q.data ?? []);
  const chosen = items.filter((i) => selection.includes(i.id));
  const batch = mode === '批量抄表';
  const actions = batch && (
    <div
      className={clsx(
        'tw:flex tw:items-center tw:justify-between tw:gap-sm',
        styles.actions,
      )}
    >
      <small className="tw:max-h-18 tw:overflow-auto">
        已选 {chosen.length} 项 {chosen.length > 0 ? ' · ' : ''}
        {chosen
          .map((i) => i.apartment + ' ' + i.no + ' ' + i.task.month)
          .join('、')}
      </small>
      <Button
        disabled={!chosen.length || chosen.length !== selection.length}
        onClick={() => start(chosen.map((i) => i.task))}
      >
        下一步
      </Button>
    </div>
  );
  const title = batch ? '批量抄表' : '水电抄表';
  const labels = batch
    ? [
        { id: 'room', label: '选择房间' },
        { id: 'readings', label: '录入读数' },
        { id: 'review', label: '核对出账' },
      ]
    : [
        { id: 'room', label: '选择房间' },
        { id: 'readings', label: '录入读数' },
      ];
  if (tasks)
    return (
      <TaskDrawer
        title={title}
        progress={{ steps: labels, current: 1 }}
        onClose={
          close ??
          (() => {
            start(undefined);
            select([]);
          })
        }
      >
        <Batch rows={tasks} back={() => start(undefined)} />
      </TaskDrawer>
    );
  const picker = (
    <>
      {(!batch || !close) && (
        <div className="tw:p-md">
          <Grid columns={2}>
            <Button
              appearance="soft"
              onClick={() => {
                choose(batch ? '抄表' : '批量抄表');
                select([]);
              }}
            >
              {batch ? '单间抄表' : '批量抄表'}
            </Button>
            <Button
              appearance="soft"
              onClick={() => void navigate('/meters?view=history')}
            >
              历史与纠正
            </Button>
          </Grid>
        </div>
      )}
      {queries.some((q) => q.error) && (
        <Notice message="部分公寓未加载" retry={refresh} />
      )}
      {queries.some((q) => q.isPending) ? (
        <Notice message="正在读取抄表任务…" />
      ) : (
        <Picker
          key={mode}
          searchText={(r) => r.person ?? ''}
          detail={(r) =>
            r.hint && <small className="tw:text-micro">{r.hint}</small>
          }
          items={items}

          initialQuery={items.find((i) => i.apartmentId === initial)?.apartment}
          selected={selection}
          onSelect={(id) => {
            const ids = mode === '批量抄表' ? toggle(selection, id) : [id];
            const selected = items.filter(
              (i) => ids.includes(i.id) && can(i.apartmentId, 'meter:record'),
            );
            if (batch) select(selected.map((i) => i.id));
            else if (selected.length) start(selected.map((i) => i.task));
          }}
        />
      )}
    </>
  );
  return close ? (
    <TaskDrawer
      title={title}
      onClose={close}
      progress={{ steps: labels, current: 0 }}
      onBack={
        batch
          ? () => {
              choose('抄表');
              select([]);
            }
          : undefined
      }
      footer={actions}
    >
      {picker}
    </TaskDrawer>
  ) : (
    <>
      {picker}
      {actions}
    </>
  );
}
