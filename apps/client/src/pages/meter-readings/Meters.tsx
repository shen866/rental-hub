import { Segments, Button } from '../../components/ui/Controls';
import { FormChoice } from '../../components/ui/FormPanels';
import { Card, CardGrid, FieldPair } from '../../components/ui/Layout';
import { TextInput } from '../../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import { ReadingFields } from '../../components/business/ReadingFields';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  feeTypesControllerList,
  feeTypesControllerCreate,
  feeTypesControllerRename,
  feeTypesControllerRemove,
  billsControllerFailures,
  billsControllerRetryFailure,
  meterReadingsControllerListTasks,
  meterReadingsControllerList,
  meterReadingsControllerRecordBatch,
  meterReadingsControllerCorrect,
  type MeterTransitionDto,
  type MeterReadingTaskDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import {
  Action,
  Amount,
  Pager,
  Reason,
  read,
  useRead,
} from '../operations/forms';
import Notice from '../../components/ui/Notice';
import ActionError from '../../components/business/ActionError';

/** 已签费用保留原约名称，设置仅影响后续选择。 */
export function Fees({ id }: { id: string }) {
  const { can } = useScope();
  const edit = can(id, 'settings:manage');
  const list = useRead(id, ['fees'], feeTypesControllerList);
  return (
    <>
      {edit && (
        <Action
          title="添加费用类型"
          id={id}
          run={(f, r) => feeTypesControllerCreate({ name: read(f, 'name') }, r)}
        >
          <label>
            费用名称
            <TextInput name="name" required maxLength={50} />
          </label>
        </Action>
      )}
      <ActionError error={list.error} />
      {list.data?.map((t) => (
        <Card stack key={t.id}>
          <strong>{t.name}</strong>
          {edit && (
            <details>
              <summary>管理费用</summary>
              <Action
                title="修改名称"
                id={id}
                run={(f, r) =>
                  feeTypesControllerRename(t.id, { name: read(f, 'name') }, r)
                }
              >
                <TextInput
                  aria-label="新名称"
                  name="name"
                  defaultValue={t.name}
                  required
                />
              </Action>
              <Action
                title="停用类型"
                id={id}
                confirm="确认停用此费用类型？"
                run={(_, r) => feeTypesControllerRemove(t.id, r)}
              />
            </details>
          )}
        </Card>
      ))}
      {!list.data?.length && !list.isPending && (
        <Notice message="暂无费用类型" />
      )}
    </>
  );
}
/** 换表和回零同时记录旧表终值和新表底数，读数仍填写本月实际示数。 */
function Transition({ prefix, title }: { prefix: string; title: string }) {
  const [kind, set] = useState('');
  return (
    <div className="stack">
      <div className="controlField">
        {title}变更
        <FormChoice
          fieldTitle={title + '变更'}
          name={prefix + 'kind'}
          value={kind}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">正常</option>
          <option value="REPLACEMENT">换表</option>
          <option value="RESET">回零</option>
        </FormChoice>
      </div>
      {kind && (
        <>
          <Amount name={prefix + 'old'} min={0} label="旧表终值" />
          <Amount name={prefix + 'new'} min={0} label="新表底数" value={0} />
          <label>
            变更原因
            <TextInput name={prefix + 'reason'} required />
          </label>
        </>
      )}
    </div>
  );
}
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
/** 任务可能同房不同月份，按任务逐个保留失败结果。 */
function Batch({ id, rows }: { id: string; rows: MeterReadingTaskDto[] }) {
  const { scope, can } = useScope();
  const client = useQueryClient();
  const batch = useMutation({
    mutationFn: async (form: FormData) => {
      const selected = rows.filter((t) => form.has(t.taskId));
      if (!selected.length) return [];
      const readings = selected.map(({ taskId, roomId, leaseId, month }) => ({
        roomId,
        leaseId,
        month,
        waterValue: Number(read(form, taskId + 'w')),
        powerValue: Number(read(form, taskId + 'p')),
        waterTransition: transition(form, taskId + 'w'),
        powerTransition: transition(form, taskId + 'p'),
      }));
      const { data } = await meterReadingsControllerRecordBatch(
        { readings },
        (await scope.enter(id)).request,
      );
      return selected.map((t, i) => ({ task: t, result: data[i] }));
    },
    onSuccess: () => client.invalidateQueries({ queryKey: scope.queryKey }),
  });
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (!batch.isPending) batch.mutate(form);
  }
  return (
    <form className="stack" onSubmit={save}>
      <CardGrid>
        {rows.map((t) => (
          <Card as="section" stack key={t.taskId}>
            <strong>
              {t.roomNo} · {t.month} ·{' '}
              {
                {
                  MISSING_INITIAL: '缺底数',
                  OVERDUE: '逾期',
                  INVALID: '异常',
                  PENDING: '待抄',
                  READ: '已抄',
                }[t.readingStatus]
              }
            </strong>
            <small>
              上次水表 {t.previousWaterValue ?? '—'} · 电表{' '}
              {t.previousPowerValue ?? '—'}
            </small>
            {can(id, 'meter:record') && (
              <Reading task={t} allow={can(id, 'meter:transition_confirm')} />
            )}
          </Card>
        ))}
      </CardGrid>
      {rows.length > 0 && can(id, 'meter:record') && (
        <Button type="submit" disabled={batch.isPending}>
          提交所选读数
        </Button>
      )}
      <ActionError error={batch.error} />
      {batch.data?.length === 0 && <small>请勾选需要抄表的房间</small>}
      {batch.data?.map(({ task, result }) => (
        <span key={task.taskId} role={result?.success ? 'status' : 'alert'}>
          {task.roomNo} · {task.month} ·{' '}
          {result?.success ? '已录入' : (result?.error ?? '请复核结果')}
        </span>
      ))}
    </form>
  );
}
/** 未勾选任务不参与提交及浏览器校验。 */
function Reading({
  task,
  allow,
}: {
  task: MeterReadingTaskDto;
  allow: boolean;
}) {
  const [enabled, toggle] = useState(false);
  const key = task.taskId;
  return (
    <>
      <label className="check">
        <input
          type="checkbox"
          name={key}
          checked={enabled}
          onChange={(e) => toggle(e.target.checked)}
        />
        录入本房读数
      </label>
      {enabled && (
        <>
          <ReadingFields water={key + 'w'} power={key + 'p'} suffix="读数" />
          {allow && (
            <FieldPair>
              <Transition title="水表" prefix={key + 'w'} />
              <Transition title="电表" prefix={key + 'p'} />
            </FieldPair>
          )}
        </>
      )}
    </>
  );
}
/** 抄表与更正分别按任务月、原记录主键提交。 */
export function Meters({ id }: { id: string }) {
  const { can } = useScope();
  const [tab, set] = useState('批量抄表');
  const [page, go] = useState(1);
  const [keyword, search] = useState('');
  const [month, filter] = useState('');
  const tasks = useRead(
    id,
    ['meterTasks', page, keyword],
    (r) =>
      meterReadingsControllerListTasks(
        { page, pageSize: 20, keyword: keyword || undefined, upcomingDays: 30 },
        r,
      ),
    tab === '批量抄表',
  );
  const history = useRead(
    id,
    ['meters', page, month],
    (r) =>
      meterReadingsControllerList(
        {
          page,
          pageSize: 20,
          meterScope: 'ROOM',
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
  const active =
    tab === '批量抄表' ? tasks : tab === '记录复核' ? history : failures;
  return (
    <>
      <Segments
        label="抄表视图"
        items={['批量抄表', '记录复核', '出账异常']}
        value={tab}
        onChange={(v) => {
          go(1);
          set(v);
        }}
      />
      {tab === '批量抄表' && (
        <label>
          待抄及未来 30 天
          <TextInput
            value={keyword}
            placeholder="房号或租客"
            onChange={(e) => {
              search(e.target.value);
              go(1);
            }}
          />
        </label>
      )}
      {tab === '记录复核' && (
        <label>
          抄表月
          <input
            type="month"
            value={month}
            onChange={(e) => {
              filter(e.target.value);
              go(1);
            }}
          />
        </label>
      )}
      {active.error ? (
        <Notice error={active.error} retry={() => void active.refetch()} />
      ) : active.isPending ? (
        <Notice message="读取中…" />
      ) : tab === '批量抄表' ? (
        <Batch id={id} rows={tasks.data.items} />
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
              <details>
                <summary>更正读数</summary>
                <Action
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
                  <Amount label="正确示数" value={m.value} min={0} />
                  <Reason />
                </Action>
              </details>
            )}
          </Card>
        ))
      ) : failures.data.length ? (
        failures.data.map((a) => (
          <Card as="div" key={a.id}>
            {a.throughDate} · {a.error}
            {can(id, 'bill:manage') && (
              <Action
                id={id}
                title="重试出账"
                run={(_, r) => billsControllerRetryFailure(a.id, r)}
              />
            )}
          </Card>
        ))
      ) : (
        <Notice message="暂无异常" />
      )}
      {tab !== '出账异常' && active.data && (
        <Pager
          total={(tab === '批量抄表' ? tasks : history).data.total}
          page={page}
          set={go}
        />
      )}
    </>
  );
}
