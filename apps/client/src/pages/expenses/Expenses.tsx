import {
  disbursementsControllerList,
  expensesControllerFailures,
  expensesControllerList,
  expensesControllerRetryFailure,
  type ExpensesControllerListView,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import {
  Notice,
  OperatingAction,
  OperationError,
} from '../../components/business';
import { Button, Card, Drawer, Flex, Grid, Pager } from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';
import { ExpenseDetail } from './ExpenseDetail';
import { status, title } from './expenseSummary';
import { Manual } from './Manual';
import { Paid } from './Paid';

/** 付款计划和工单跳转保留公寓、合同及当前筛选条件。 */
export default function Expenses({ id }: { id: string }) {
  const { can } = useScope();
  const [params, set] = useSearchParams();
  const contract = params.get('contract') || undefined;
  const [view, filter] = useState<ExpensesControllerListView>('ALL');
  const [page, go] = useState(1);
  const [item, select] = useState(params.get('item'));
  const [tab, choose] = useState('应付计划');
  const list = useRead(
    id,
    ['expenses', page, view, contract],
    (r) =>
      expensesControllerList(
        { page, pageSize: 20, view, masterLeaseId: contract },
        r,
      ),
    tab === '应付计划',
  );
  const flows = useRead(
    id,
    ['outgoing', page],
    (r) => disbursementsControllerList({ page, pageSize: 20 }, r),
    tab === '付款流水',
  );
  const errors = useRead(
    id,
    ['expenseFailures'],
    expensesControllerFailures,
    tab === '出账异常',
  );
  function close() {
    select(null);
    params.delete('item');
    set(params, { replace: true });
  }
  return (
    <>
      <Flex align="center" justify="space-between" gap="sm" wrap>
        {['应付计划', '付款流水', '出账异常'].map((t) => (
          <Button
            appearance="link"
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              choose(t);
              go(1);
            }}
          >
            {t}
          </Button>
        ))}
        {can(id, 'expense:manage') && (
          <Button onClick={() => select('new')}>其他支出</Button>
        )}
      </Flex>
      {contract && (
        <Button
          appearance="link"
          onClick={() => {
            set({ apt: id });
            go(1);
          }}
        >
          取消拿房合同筛选
        </Button>
      )}
      <OperationError error={list.error ?? flows.error ?? errors.error} />
      {tab === '应付计划' ? (
        <>
          <Flex align="center" justify="space-between" gap="sm" wrap>
            {(
              [
                ['ALL', '全部应付'],
                ['TODO', '待办'],
                ['PAID', '已付'],
                ['VOID', '已作废'],
              ] as const
            ).map(([v, name]) => (
              <Button
                appearance="link"
                key={v}
                aria-pressed={view === v}
                onClick={() => {
                  filter(v);
                  go(1);
                }}
              >
                {name}
              </Button>
            ))}
          </Flex>
          <Grid>
            {list.data?.items.map((e) => (
              <Card stack key={e.id}>
                <h3>
                  {title(e)} · {status[e.status]}
                </h3>
                <span>
                  {e.dueDate.slice(0, 10)} 到期 ·{' '}
                  {e.payee ?? e.masterLease?.landlord?.name}
                </span>
                <strong>
                  应付 {money(e.totalAmount)} · 已付 {money(e.paidAmount)}
                </strong>
                <Button appearance="link" onClick={() => select(e.id)}>
                  应付详情
                </Button>
              </Card>
            ))}
          </Grid>
          {list.data && (
            <Pager page={page} onPageChange={go} total={list.data.total} />
          )}
        </>
      ) : tab === '付款流水' ? (
        <>
          {flows.data?.items.map((d) => (
            <Card key={d.id}>
              <Paid id={id} row={d} />
              <Button appearance="link" onClick={() => select(d.expenseId)}>
                查看原应付
              </Button>
            </Card>
          ))}
          {flows.data && (
            <Pager page={page} onPageChange={go} total={flows.data.total} />
          )}
        </>
      ) : errors.data?.length ? (
        errors.data.map((e) => (
          <Card key={e.id}>
            {e.throughDate} · {e.error}
            {can(id, 'expense:manage') && (
              <OperatingAction
                id={id}
                title="重试应付出账"
                run={(_, r) => expensesControllerRetryFailure(e.id, r)}
              />
            )}
          </Card>
        ))
      ) : (
        <Notice message={errors.isPending ? '读取中…' : '暂无异常'} />
      )}
      {item === 'new' && !can(id, 'expense:manage') ? (
        <Notice message="当前公寓没有登记支出权限，请切换公寓" />
      ) : (
        item && (
          <Drawer
            title={item === 'new' ? '其他支出' : '应付详情'}
            onClose={close}
          >
            {item === 'new' ? (
              <Manual id={id} done={select} />
            ) : (
              <ExpenseDetail id={id} key={item} item={item} inspect={select} />
            )}
          </Drawer>
        )
      )}
    </>
  );
}
