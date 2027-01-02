import { ContractPayables } from './ContractPayables';
import { ExpensePayment } from './ExpensePayment';
import { Manual } from './Manual';
import {
  utilityMeterControllerOverview,
  utilityMeterControllerConfirm,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import {
  DetailSummary,
  Notice,
  OperatingAction,
} from '../../components/business';
import {
  ActionGrid,
  useConfirmation,
  type Action,
  Button,
  Card,
  Choice,
  Drawer,
  Flex,
  Info,
  Grid,
  TextInput,
  Empty,
  LoadingState,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { read } from '@rental-hub/frontend/read';
import { today } from '../../lib/today';
import { useRead } from '../../auth/useRead';
import { UtilityForm } from './UtilityForm';
import { status } from './expenseSummary';

const titles = {
  base: '登记起始读数',
  correct: '更正读数',
  read: '登记总表读数',
  bill: '水电应付',
  history: '抄表记录',
  confirm: '确认应付',
  adjust: '调整应付',
  pay: '登记付款',
};
/** 公寓、合同和水电应付共享同一份按月核对视图。 */
export function UtilityMeter({
  id,
  contract,
  month,
  inspect,
  close,
}: {
  id: string;
  contract: string;
  month?: string;
  inspect?: (item: string) => void;
  close: () => void;
}) {
  const { label, can } = useScope();
  const ask = useConfirmation();
  const navigate = useNavigate();
  const query = useRead(id, ['utility', contract], (r) =>
    utilityMeterControllerOverview(contract, r),
  );
  const [task, open] = useState<keyof typeof titles | ''>('');
  const [period, select] = useState(month ?? today().slice(0, 7));
  const [actual, set] = useState('');
  const data = query.data;
  const current = data?.records.filter((r) => !r.replaced) ?? [];
  const row = current.find((r) => r.day.startsWith(period));
  const e = data?.expenses.find((r) => r.utilityMonth === period);
  function openBill(item: string) {
    close();
    if (inspect) return inspect(item);
    void navigate('/expenses?apt=' + id + '&item=' + item);
  }
  const edit = data?.operating && can(id, 'meter:record');
  const back = () =>
    task
      ? open(['confirm', 'adjust', 'pay'].includes(task) ? 'bill' : '')
      : close();
  const items: Action[] = [];
  const requiresTransition = !!(row?.water.transition || row?.power.transition);
  if (
    edit &&
    (!row || row === current[0]) &&
    (!requiresTransition || can(id, 'meter:transition_confirm'))
  ) {
    const readingTask = !data.base ? 'base' : row ? 'correct' : 'read';
    items.push({
      id: 'read',
      label: titles[readingTask],
      icon: 'Meter',
      primary: true,
      onClick: () => open(readingTask),
    });
  }
  items.push(
    {
      id: 'bill',
      label: titles.bill,
      icon: 'Bill',
      onClick: () => open('bill'),
    },
    {
      id: 'history',
      label: titles.history,
      icon: 'History',
      onClick: () => open('history'),
    },
  );
  const billing = ['bill', 'confirm', 'adjust', 'pay'].includes(task);
  const metrics = billing
    ? [
        ['估算金额', row ? money(row.estimate) : '—'],
        ['账单金额', e ? money(e.totalAmount) : '—'],
        ['状态', e ? status[e.status] : '待核对'],
      ]
    : [
        [
          '水表（吨）',
          row?.water.value ??
            current[0]?.water.value ??
            data?.base?.water ??
            '—',
        ],
        [
          '电表（度）',
          row?.power.value ??
            current[0]?.power.value ??
            data?.base?.power ??
            '—',
        ],
        ['抄表状态', row ? '已抄表' : data?.base ? '待抄表' : '缺起始数'],
      ];
  const summary = (
    <DetailSummary
      icon={billing ? 'Bill' : 'Meter'}
      kind={billing ? 'fin' : 'unit'}
      title={label(id)}
      description={'拿房合同 ' + contract.slice(-8) + ' · ' + period}
    >
      <Grid columns={3} data-summary-row="">
        {metrics.map(([key, value]) => (
          <div key={key}>
            <small>{key}</small>
            <strong className="tw:block">{value}</strong>
          </div>
        ))}
      </Grid>
    </DetailSummary>
  );
  const billActions: Action[] = [
    { id: 'meter', icon: 'Meter', label: '总表详情', onClick: () => open('') },
  ];
  if (data?.operating && e?.status === 'UNPAID') {
    if (!e.paidAmount && can(id, 'expense:adjust'))
      billActions.push({
        id: 'adjust',
        icon: 'EditS',
        label: titles.adjust,
        onClick: () => open('adjust'),
      });
    if (can(id, 'disbursement:pay'))
      billActions.push({
        id: 'pay',
        primary: true,
        icon: 'Outgo',
        label: titles.pay,
        onClick: () => open('pay'),
      });
  }
  if (row && data?.operating && !e && can(id, 'expense:manage'))
    billActions.push({
      id: 'confirm',
      primary: true,
      icon: 'Bill',
      label: titles.confirm,
      onClick: () => {
        set(String(row.estimate));
        open('confirm');
      },
    });
  return createPortal(
    <Drawer
      size="large"
      title={task ? titles[task] : '公寓总表'}
      grouped
      onBack={back}
      onClose={close}
    >
      {query.error || !data ? (
        query.error ? (
          <Notice error={query.error} retry={() => void query.refetch()} />
        ) : (
          <LoadingState>读取总表…</LoadingState>
        )
      ) : (
        <Flex direction="column" gap="card-gap">
          {summary}
          {task === 'pay' && e ? (
            <ExpensePayment id={id} expense={e} close={back} />
          ) : task === 'adjust' && e ? (
            <Manual id={id} expense={e} done={back} />
          ) : !task ? (
            <>
              <Choice
                label="账期"
                options={Array.from(
                  new Set([
                    today().slice(0, 7),
                    period,
                    ...data.contractExpenses.map((b) =>
                      b.periodStart.slice(0, 7),
                    ),
                    ...data.expenses.flatMap((b) =>
                      b.utilityMonth ? [b.utilityMonth] : [],
                    ),
                    ...current.map((r) => r.day.slice(0, 7)),
                  ]),
                )
                  .sort()
                  .reverse()
                  .map((value) => ({ value, label: value }))}
                value={period}
                onChange={select}
              />
              <ContractPayables
                bills={[
                  ...data.contractExpenses.filter((b) =>
                    b.periodStart.startsWith(period),
                  ),
                  ...(e ? [e] : []),
                ]}
                inspect={openBill}
              />
              <Card stack>
                <h3>本期水电费用</h3>
                {(['water', 'power'] as const).map((k) => {
                  const d = row?.[k];
                  return (
                    <Info
                      key={k}
                      label={k === 'water' ? '水表（吨）' : '电表（度）'}
                    >
                      {d
                        ? d.start +
                          ' → ' +
                          d.value +
                          ' · ' +
                          d.usage +
                          ' × ' +
                          d.price +
                          ' = ' +
                          money(d.cost)
                        : '上次 ' +
                          (current[0]?.[k].value ?? data.base?.[k] ?? '—')}
                    </Info>
                  );
                })}
                <Info label="估算合计">{row ? money(row.estimate) : '—'}</Info>
                <Info label="房东账单">
                  {e
                    ? money(e.totalAmount) + ' · ' + status[e.status]
                    : '待核对'}
                </Info>
              </Card>
              <small>
                {row
                  ? row.day + ' 已登记 · '
                  : current[0]
                    ? '上次抄表 ' + current[0].day + ' · '
                    : ''}
                {!data.operating
                  ? '该合同仅可回查历史'
                  : !edit
                    ? '当前岗位仅可查看读数'
                    : !data.base
                      ? '请先登记水电起始读数'
                      : '总表仅用于核对房东账单，不计入租客费用。'}
              </small>
              <ActionGrid gapBefore="none" items={items} />
            </>
          ) : task === 'history' ? (
            <>
              {data.records.map((r) => (
                <Card stack key={r.id}>
                  <h3>
                    {r.day} · {money(r.estimate)} {r.replaced ? '更正前' : ''}
                  </h3>
                  {[r.water, r.power].map((d, i) => (
                    <div key={i}>
                      <Info label={i ? '电表' : '水表'}>
                        {d.start} → {d.value} · {d.usage} × {d.price} ={' '}
                        {money(d.cost)}
                      </Info>
                      {d.transition && (
                        <small>
                          {d.transition.kind === 'RESET' ? '回零' : '换表'} ·
                          旧表 {d.transition.oldFinalValue} · 新表{' '}
                          {d.transition.newInitialValue}
                        </small>
                      )}
                    </div>
                  ))}
                  {r.reason && <small>{r.reason}</small>}
                </Card>
              ))}
              {data.base ? (
                <Card>
                  起始读数 {data.base.day} · 水 {data.base.water} · 电{' '}
                  {data.base.power}
                </Card>
              ) : (
                <Empty>暂无读数</Empty>
              )}
            </>
          ) : task === 'bill' ? (
            <>
              <Card stack>
                {row ? (
                  <>
                    <Info
                      label={
                        '水费 · ' + row.water.usage + ' 吨 × ' + row.water.price
                      }
                    >
                      {money(row.water.cost)}
                    </Info>
                    <Info
                      label={
                        '电费 · ' + row.power.usage + ' 度 × ' + row.power.price
                      }
                    >
                      {money(row.power.cost)}
                    </Info>
                    <Info label="估算合计">{money(row.estimate)}</Info>
                  </>
                ) : (
                  <small>本期尚未登记读数</small>
                )}
                {e && (
                  <>
                    <Info label="已付">{money(e.paidAmount)}</Info>
                    <Info label="与估算差额">
                      {row ? money(e.totalAmount - row.estimate) : '—'}
                    </Info>
                    <small>{e.note}</small>
                    {e.paidAmount > 0 && (
                      <p>已登记付款。更正保留原付款，请另行核对差额。</p>
                    )}
                    <Button appearance="link" onClick={() => openBill(e.id)}>
                      查看应付单
                    </Button>
                  </>
                )}
              </Card>
              <ActionGrid gapBefore="none" items={billActions} />
            </>
          ) : task === 'confirm' && row ? (
            <OperatingAction
              id={id}
              title="确认水电应付"
              done={back}
              run={async (f, r) => {
                if (
                  !(await ask(
                    label(id) +
                      ' · ' +
                      period +
                      ' · 估算 ' +
                      money(row.estimate) +
                      ' · 实际应付 ' +
                      money(Number(actual)),
                    { title: '确认水电应付', action: '确认保存' },
                  ))
                )
                  return false;
                return utilityMeterControllerConfirm(
                  contract,
                  {
                    readingId: row.id,
                    amount: Number(actual),
                    reason: read(f, 'reason'),
                  },
                  r,
                );
              }}
            >
              <TextInput
                decimal
                required
                min={0.01}
                label="实际应付（元）"
                value={actual}
                onChange={(ev) => set(ev.target.value)}
              />
              <TextInput
                label="差额原因"
                name="reason"
                required={Number(actual) !== row.estimate}
              />
              <small>确认后生成待付款单据，不自动付款。</small>
            </OperatingAction>
          ) : (
            <UtilityForm
              id={id}
              contract={contract}
              data={data}
              key={current[0]?.id ?? data.base?.day ?? 'initial'}
              correct={task === 'correct'}
              done={(day) => {
                select(day.slice(0, 7));
                open('');
              }}
            />
          )}
        </Flex>
      )}
    </Drawer>,
    document.body,
  );
}
