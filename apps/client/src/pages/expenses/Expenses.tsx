import { ApartmentChoices } from '../../components/business/ApartmentChoices';
import { UtilityMeter } from './UtilityMeter';
import { useRead } from '../../auth/useRead';
import {
  utilityMeterControllerCurrent,
  disbursementsControllerList,
  expensesControllerFailures,
  expensesControllerList,
  expensesControllerRetryFailure,
  type Expense,
  type ExpensesControllerListView,
  ManualExpenseDtoExpenseType,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, OperatingAction } from '../../components/business';
import {
  Choice,
  Button,
  Card,
  Drawer,
  Flex,
  Segments,
  Empty,
  LoadingState,
} from '@rental-hub/ui';
import { balance } from './expenseSummary';
import { money } from '../../lib/money';
import { ExpenseRow } from './ExpenseRow';
import { PortfolioRows } from '../../components/business/PortfolioRows';
import CashRecovery from '../bills/CashRecovery';
import { ExpenseDetail } from './ExpenseDetail';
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
  const { can, scope } = useScope();
  const [params, set] = useSearchParams();
  const apt = params.get('apt');
  const contract = apt ? params.get('contract') || undefined : undefined;
  const initial = params.get('item');
  const [view, filter] = useState<ExpensesControllerListView>(() =>
    params.get('view') === 'TODO' ? 'TODO' : 'ALL',
  );
  const [category, setCategory] = useState<ManualExpenseDtoExpenseType | ''>(
    '',
  );
  const [tab, choose] = useState<(typeof tabs)[number]['value']>('plan');
  const members = scope.apartments.filter((a) => !apt || a.apartmentId === apt);
  const location = useLocation();
  const navigate = useNavigate();
  const writable = members.filter((a) => can(a.apartmentId, 'expense:manage'));
  const [detail, select] = useState(() => {
    if (initial === 'new' && writable.length === 1)
      return { id: writable[0].apartmentId, item: initial };
    return apt && initial && members.length
      ? { id: apt, item: initial }
      : undefined;
  });
  const direct = initial === 'new';
  const [meter, setMeter] = useState('');
  const current = useRead(
    meter,
    ['utilityContract'],
    (r) => utilityMeterControllerCurrent(r),
    !!meter && meter !== 'pick' && !contract,
  );
  const selectedContract = contract ?? current.data?.[0];

  const register = {
    title: '登记支出',
    permission: 'expense:manage',
    open: (id: string) => select({ id, item: 'new' }),
  };
  function close() {
    if (direct && location.key !== 'default') {
      void navigate(-1);
      return;
    }
    select(undefined);
    if (initial) {
      params.delete('item');
      set(params, { replace: true });
    }
  }
  return (
    <>
      {members.map((member) => (
        <CashRecovery key={member.membershipId} member={member} />
      ))}
      {direct && !detail && (
        <Drawer title="登记支出 · 选择公寓" onClose={close}>
          {writable.length ? (
            <Card>
              <ApartmentChoices items={writable} onSelect={register.open} />
            </Card>
          ) : (
            <Notice message="当前公寓组合中没有可登记支出的公寓。" />
          )}
        </Drawer>
      )}
      <div className="tw:grid tw:gap-sm tw:mb-md">
        <Segments<typeof tab>
          label="支出视图"
          items={tabs}
          value={tab}
          onChange={choose}
          className="tw:desktop:max-w-120"
        />
        {tab === 'plan' && (
          <Flex align="center" justify="space-between" gap="sm" wrap>
            <div
              role="group"
              aria-label="应付状态"
              className="tw:flex tw:gap-xs tw:max-phone-wide:gap-0"
            >
              {(
                [
                  ['ALL', '全部应付'],
                  ['TODO', '待办'],
                  ['PAID', '已付'],
                  ['VOID', '已作废'],
                ] as const
              ).map(([value, name]) => (
                <Button
                  key={value}
                  appearance="plain"
                  className="tw:px-sm tw:max-phone-wide:px-xs tw:text-label tw:text-secondary tw:font-medium tw:rounded-button tw:aria-pressed:bg-selected tw:aria-pressed:text-accent tw:aria-pressed:font-semibold"
                  aria-pressed={view === value}
                  onClick={() => filter(value)}
                >
                  {name}
                </Button>
              ))}
            </div>
            <Choice
              autoWidth
              label="支出分类"
              value={category}
              options={[
                { value: '', label: '全部分类' },
                ...Object.values(ManualExpenseDtoExpenseType).map((t) => ({
                  value: t,
                  label: t,
                })),
              ]}
              onChange={(v) =>
                setCategory(
                  Object.values(ManualExpenseDtoExpenseType).find(
                    (t) => t === v,
                  ) ?? '',
                )
              }
            />
            {members.length > 0 && (
              <Button
                appearance="link"
                aria-label="公寓总表"
                className="tw:shrink-0 tw:max-phone-wide:px-0 tw:max-phone-wide:text-label"
                icon="Meter"
                onClick={() =>
                  setMeter(
                    members.length === 1 ? members[0].apartmentId : 'pick',
                  )
                }
              >
                <span className="tw:max-phone-wide:hidden">公寓</span>总表
              </Button>
            )}
          </Flex>
        )}
      </div>
      {meter === 'pick' ? (
        <Drawer title="选择公寓" onClose={() => setMeter('')}>
          <Card>
            <ApartmentChoices items={members} onSelect={setMeter} />
          </Card>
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
            {current.error ? (
              <Notice
                error={current.error}
                busy={current.isFetching}
                retry={() => void current.refetch()}
              />
            ) : current.isPending ? (
              <LoadingState>正在加载…</LoadingState>
            ) : (
              <Empty
                action={
                  <Button
                    appearance="soft"
                    disabled={current.isFetching}
                    onClick={() => void current.refetch()}
                  >
                    重新加载
                  </Button>
                }
              >
                暂无拿房合同
              </Empty>
            )}
          </Drawer>
        ))
      )}
      {contract && (
        <Button
          appearance="link"
          onClick={() => {
            set(view === 'TODO' ? { view: 'TODO' } : {});
          }}
        >
          取消拿房合同筛选
        </Button>
      )}

      {tab === 'plan' ? (
        <PortfolioRows<Expense>
          apt={apt}
          paged
          action={register}
          pageSummary={
            view === 'TODO'
              ? (rows, total) => (
                  <strong>
                    {rows.length < total ? '本页待付' : '待付合计'}{' '}
                    {money(
                      rows.reduce(
                        (sum, e) =>
                          sum + Math.max(0, Math.round(balance(e) * 100)),
                        0,
                      ) / 100,
                    )}
                  </strong>
                )
              : undefined
          }
          queryKey={['expenses', view, contract, category]}
          load={async (r, page, pageSize) =>
            (
              await expensesControllerList(
                {
                  page,
                  pageSize,
                  view,
                  masterLeaseId: contract,
                  expenseType: category || undefined,
                },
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
            <ExpenseRow
              expense={e}
              apartment={members.length > 1 ? apartment : undefined}
              open={() => select({ id, item: e.id })}
            />
          )}
        </PortfolioRows>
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
            <Card flush>
              {members.length > 1 && (
                <small className="tw:block tw:pt-md">{apartment}</small>
              )}
              <Paid
                id={id}
                row={d}
                inspect={() => select({ id, item: d.expenseId })}
              />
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
          size="large"
          grouped
          title={detail.item === 'new' ? '登记支出' : '应付详情'}
          onClose={close}
        >
          {detail.item === 'new' ? (
            can(detail.id, 'expense:manage') ? (
              <Manual
                id={detail.id}
                done={(item) => {
                  if (direct) {
                    const next = new URLSearchParams(params);
                    next.set('apt', detail.id);
                    next.set('item', item);
                    set(next, { replace: true });
                  } else select({ ...detail, item });
                }}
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
