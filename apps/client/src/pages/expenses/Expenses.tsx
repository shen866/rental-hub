import { UtilityMeter } from './UtilityMeter';
import { useRead } from '../../auth/useRead';
import {
  utilityMeterControllerCurrent,
  disbursementsControllerList,
  expensesControllerFailures,
  expensesControllerList,
  expensesControllerRetryFailure,
  type ExpensesControllerListView,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, OperatingAction } from '../../components/business';
import { Button, Card, Drawer, Flex, ListRow } from '../../components/ui';
import { money } from '../../lib/money';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import CashRecovery from '../bills/CashRecovery';
import { ExpenseDetail } from './ExpenseDetail';
import { status, title } from './expenseSummary';
import { Manual } from './Manual';
import { Paid } from './Paid';

const tabs = [
  { value: 'plan', label: '应付计划' },
  { value: 'payments', label: '付款流水' },
  { value: 'issues', label: '出账异常' },
] as const;

// 与应付接口的分页顺序保持一致。
const expenseOrder = { UNPAID: 0, PAID: 1, VOID: 2, REFUND_PENDING: 3 };

/** 付款计划和工单跳转保留公寓、合同及当前筛选条件。 */
export default function Expenses() {
  const { can, scope, label } = useScope();
  const [params, set] = useSearchParams();
  const apt = params.get('apt');
  const contract = apt ? params.get('contract') || undefined : undefined;
  const initial = params.get('item');
  const [view, filter] = useState<ExpensesControllerListView>('ALL');
  const [tab, choose] = useState<(typeof tabs)[number]['value']>('plan');
  const members = scope.apartments.filter((a) => !apt || a.apartmentId === apt);
  const [detail, select] = useState(
    apt && initial && members.length ? { id: apt, item: initial } : undefined,
  );
  const [meter, setMeter] = useState('');
  const current = useRead(
    meter,
    ['utilityContract'],
    (r) => utilityMeterControllerCurrent(r),
    !!meter && meter !== 'pick' && !contract,
  );
  const selectedContract = contract ?? current.data?.[0];
  const canCreate = members.some((a) => can(a.apartmentId, 'expense:manage'));
  const register = {
    title: '登记支出',
    permission: 'expense:manage',
    open: (id: string) => select({ id, item: 'new' }),
  };
  function close() {
    select(undefined);
    if (apt && initial) {
      params.delete('item');
      set(params, { replace: true });
    }
  }
  return (
    <>
      {members.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {initial === 'new' && !apt && !canCreate && (
        <Notice message="当前公寓组合中没有可登记支出的公寓。" />
      )}
      <Flex align="center" justify="space-between" gap="sm" wrap>
        {tabs.map(({ value: t, label }) => (
          <Button
            appearance="link"
            key={t}
            aria-pressed={tab === t}
            onClick={() => choose(t)}
          >
            {label}
          </Button>
        ))}
      </Flex>
      {tab === 'plan' && members.length > 0 && (
        <Button
          appearance="link"
          icon="Meter"
          onClick={() =>
            setMeter(members.length === 1 ? members[0].apartmentId : 'pick')
          }
        >
          公寓总表
        </Button>
      )}
      {meter === 'pick' ? (
        <Drawer title="选择公寓" onClose={() => setMeter('')}>
          {members.map((a) => (
            <ListRow
              key={a.apartmentId}
              title={label(a.apartmentId)}
              icon="Building"
              onClick={() => setMeter(a.apartmentId)}
            />
          ))}
        </Drawer>
      ) : (
        meter &&
        members.some((a) => a.apartmentId === meter) &&
        (selectedContract ? (
          <UtilityMeter
            id={meter}
            contract={selectedContract}
            inspect={(item) => select({ id: meter, item })}
            close={() => setMeter('')}
          />
        ) : (
          <Drawer title="公寓总表" onClose={() => setMeter('')}>
            <Notice
              error={current.error}
              message={
                current.error
                  ? undefined
                  : current.isPending
                    ? '正在加载…'
                    : '暂无拿房合同'
              }
              retry={() => void current.refetch()}
            />
          </Drawer>
        ))
      )}
      {contract && (
        <Button
          appearance="link"
          onClick={() => {
            set(apt ? { apt } : {});
          }}
        >
          取消拿房合同筛选
        </Button>
      )}

      {tab === 'plan' ? (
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
                onClick={() => filter(v)}
              >
                {name}
              </Button>
            ))}
          </Flex>
          <PortfolioRows
            apt={apt}
            paged
            action={register}
            queryKey={['expenses', view, contract]}
            load={async (r, page, pageSize) =>
              (
                await expensesControllerList(
                  { page, pageSize, view, masterLeaseId: contract },
                  r,
                )
              ).data
            }
            compare={(a, b) =>
              expenseOrder[a.status] - expenseOrder[b.status] ||
              a.dueDate.localeCompare(b.dueDate) ||
              a.id.localeCompare(b.id)
            }
          >
            {(id, e, apartment) => (
              <Card stack key={e.id}>
                <small>{apartment}</small>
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
                <Button
                  appearance="link"
                  onClick={() => select({ id, item: e.id })}
                >
                  应付详情
                </Button>
              </Card>
            )}
          </PortfolioRows>
        </>
      ) : tab === 'payments' ? (
        <PortfolioRows
          key="payments"
          apt={apt}
          paged
          action={register}
          queryKey={['outgoing']}
          load={async (r, page, pageSize) =>
            (await disbursementsControllerList({ page, pageSize }, r)).data
          }
          compare={(a, b) =>
            b.paidAt.localeCompare(a.paidAt) || b.id.localeCompare(a.id)
          }
        >
          {(id, d, apartment) => (
            <Card key={d.id}>
              <small>{apartment}</small>
              <Paid id={id} row={d} />
              <Button
                appearance="link"
                onClick={() => select({ id, item: d.expenseId })}
              >
                查看原应付
              </Button>
            </Card>
          )}
        </PortfolioRows>
      ) : (
        <PortfolioRows
          key="failures"
          apt={apt}
          action={register}
          queryKey={['expenseFailures']}
          load={async (r) => {
            const { data } = await expensesControllerFailures(r);
            return { items: data, total: data.length };
          }}
          compare={(a, b) => b.throughDate.localeCompare(a.throughDate)}
        >
          {(id, e, apartment) => (
            <Card key={e.id}>
              <small>{apartment}</small>
              {e.throughDate} · {e.error}
              {can(id, 'expense:manage') && (
                <OperatingAction
                  inline
                  id={id}
                  title="重试应付出账"
                  run={(_, r) => expensesControllerRetryFailure(e.id, r)}
                />
              )}
            </Card>
          )}
        </PortfolioRows>
      )}
      {detail && (
        <Drawer
          grouped={detail.item === 'new'}
          title={
            detail.item === 'new'
              ? '登记支出'
              : label(detail.id) + ' · 应付详情'
          }
          onClose={close}
        >
          {detail.item === 'new' ? (
            can(detail.id, 'expense:manage') ? (
              <Manual
                id={detail.id}
                done={(item) => select({ ...detail, item })}
              />
            ) : (
              <Notice message="当前公寓没有登记支出权限" />
            )
          ) : (
            <ExpenseDetail
              id={detail.id}
              key={detail.item}
              item={detail.item}
              inspect={(item) => select({ ...detail, item })}
            />
          )}
        </Drawer>
      )}
    </>
  );
}
