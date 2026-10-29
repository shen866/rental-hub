import { Button, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerListOptions,
  useExpensesControllerFailures,
  useExpensesControllerGenerate,
  useExpensesControllerList,
  useExpensesControllerRemove,
  useExpensesControllerRetryFailure,
  useExpensesControllerVoid,
  useMasterLeasesControllerList,
  type Expense,
  type ExpensesControllerListView,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import Pager from '../../components/Pager';
import { ListState, Status } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { useUrlParam } from '../../hooks/useUrlParam';
import { date, errorMessage, money } from '../../lib/format';
import ModuleLayout from '../modules/ModuleLayout';
import ExpenseForm from './ExpenseForm';
import ExpenseHistory from './ExpenseHistory';
import ExpensePaymentSheet from './ExpensePaymentSheet';
import ExpenseRecoverySheet from './ExpenseRecoverySheet';
import UtilityBillSheet from './UtilityBillSheet';

const expenseStatusText = (status: string) =>
  ({
    UNPAID: '待付',
    PENDING: '待抄表',
    PAID: '已付',
    VOID: '已作废',
    REFUND_PENDING: '待追回',
  })[status] ?? status;

/** 办理应付生成、手工支出、付款、水电补录、调整与作废的完整链路。 */
export default function ExpensesPage() {
  const navigate = useNavigate();
  const [view, setView] = useUrlParam('view', 'TODO');
  const [apartmentId, setApartmentId] = useUrlParam('apartmentId');
  const [masterLeaseId, setMasterLeaseId] = useUrlParam('masterLeaseId');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [paying, setPaying] = useState<Expense | null>(null);
  const [recovering, setRecovering] = useState<Expense | null>(null);
  const [utility, setUtility] = useState<Expense | null>(null);
  const [detailId, setDetailId] = useState('');
  const [danger, setDanger] = useState<{
    action: 'void' | 'remove';
    expense: Expense;
  } | null>(null);
  const { page, pageSize, setPage, resetPage } = useServerPagination();
  const query = useExpensesControllerList({
    view: view as ExpensesControllerListView,
    apartmentId: apartmentId || undefined,
    masterLeaseId: masterLeaseId || undefined,
    page,
    pageSize,
  });
  const apartments = useApartmentsControllerListOptions({ pageSize: 100 });
  const leases = useMasterLeasesControllerList({ pageSize: 100 });
  const failures = useExpensesControllerFailures();
  const refresh = () => {
    void query.refetch();
    void failures.refetch();
  };
  const generate = useExpensesControllerGenerate({
    mutation: {
      onSuccess(response) {
        Toast.show(
          `处理 ${response.data.masterLeaseCount} 份合同，新增 ${response.data.expenseIds.length} 笔应付`,
        );
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const retry = useExpensesControllerRetryFailure({
    mutation: {
      onSuccess() {
        Toast.show('重试完成');
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const voidExpense = useExpensesControllerVoid({
    mutation: {
      onSuccess() {
        Toast.show('应付已作废');
        setDanger(null);
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const remove = useExpensesControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('应付已删除');
        setDanger(null);
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const expenses = query.data?.data.items ?? [];
  const leaseNames = new Map(
    (leases.data?.data.items ?? []).map((lease) => [
      lease.id,
      `${lease.apartment.name} · ${lease.landlord.name}`,
    ]),
  );
  const pending =
    danger?.action === 'void' ? voidExpense.isPending : remove.isPending;
  return (
    <ModuleLayout
      title="应付与支出"
      eyebrow="PAYABLE"
      description="付款、调整和撤销均保留流水，金额以服务端结果为准。"
    >
      <Can permission={PERMISSIONS.expenseManage}>
        <div className="room-list-actions">
          <Button color="primary" onClick={() => setFormOpen(true)}>
            登记支出
          </Button>
          <Button
            loading={generate.isPending}
            onClick={() =>
              generate.mutate({
                data: { masterLeaseId: masterLeaseId || undefined },
              })
            }
          >
            生成应付
          </Button>
        </div>
      </Can>
      <Selector
        options={[
          { label: '待办', value: 'TODO' },
          { label: '全部', value: 'ALL' },
          { label: '已付', value: 'PAID' },
          { label: '已作废', value: 'VOID' },
        ]}
        value={[view]}
        onChange={(value) => {
          setView(value[0] ?? 'TODO');
          resetPage();
        }}
      />
      <Selector
        options={[
          { label: '全部公寓', value: '' },
          ...(apartments.data?.data.items ?? []).map((item) => ({
            label: item.name,
            value: item.id,
          })),
        ]}
        value={[apartmentId]}
        onChange={(value) => {
          setApartmentId(value[0] ?? '');
          resetPage();
        }}
      />
      <Selector
        options={[
          { label: '全部拿房合同', value: '' },
          ...(leases.data?.data.items ?? []).map((item) => ({
            label: `${item.apartment.name} · ${item.landlord.name}`,
            value: item.id,
          })),
        ]}
        value={[masterLeaseId]}
        onChange={(value) => {
          setMasterLeaseId(value[0] ?? '');
          resetPage();
        }}
      />
      {(failures.data?.data ?? []).map((failure) => (
        <div className="ledger-row" key={failure.id}>
          <span>
            出账失败：{failure.error}
            <small>{date(failure.throughDate)}</small>
          </span>
          <Button
            size="mini"
            loading={retry.isPending && retry.variables?.id === failure.id}
            onClick={() => retry.mutate({ id: failure.id })}
          >
            重试
          </Button>
        </div>
      ))}
      <ListState
        loading={query.isLoading}
        error={query.error}
        empty={!expenses.length}
        onRetry={() => void query.refetch()}
        emptyText="没有符合条件的应付记录"
      />
      <section className="simple-list">
        {expenses.map((expense) => {
          const remaining = expense.totalAmount - expense.paidAmount;
          const hasCash =
            expense.paidAmount !== 0 || expense.disbursements.length > 0;
          return (
            <div className="contract-panel" key={expense.id}>
              <Status>{expenseStatusText(expense.status)}</Status>
              <h3>
                {expense.payee ??
                  leaseNames.get(expense.masterLeaseId ?? '') ??
                  expense.apartment?.name ??
                  '经营应付'}
              </h3>
              <p>
                {expense.expenseCategory ?? expense.billKind ?? expense.source}{' '}
                · {date(expense.billingDate)} 至 {date(expense.dueDate)}
              </p>
              <div className="master-money">
                <span>
                  应付 <b>{money(expense.totalAmount)}</b>
                </span>
                <span>
                  待付 <b>{money(Math.max(0, remaining))}</b>
                </span>
              </div>
              <div className="room-list-actions">
                <Button
                  size="mini"
                  onClick={() =>
                    setDetailId(detailId === expense.id ? '' : expense.id)
                  }
                >
                  {detailId === expense.id ? '收起' : '详情'}
                </Button>
                <Can permission={PERMISSIONS.expenseManage}>
                  {expense.source === 'MANUAL' && expense.status !== 'VOID' && (
                    <Button size="mini" onClick={() => setEditing(expense)}>
                      调整
                    </Button>
                  )}
                  {expense.status === 'UNPAID' && remaining >= 1 && (
                    <Button size="mini" onClick={() => setPaying(expense)}>
                      付款
                    </Button>
                  )}
                  {expense.status === 'PENDING' &&
                    expense.masterLease?.utilityBillingMode ===
                      'LANDLORD_BILL' && (
                      <Button size="mini" onClick={() => setUtility(expense)}>
                        录入水电账单
                      </Button>
                    )}
                  {expense.status === 'PENDING' &&
                    expense.masterLease &&
                    expense.masterLease.utilityBillingMode !==
                      'LANDLORD_BILL' && (
                      <Button
                        size="mini"
                        onClick={() =>
                          void navigate(
                            `/meter-readings?tab=master&masterLeaseId=${expense.masterLeaseId}`,
                          )
                        }
                      >
                        去抄总表
                      </Button>
                    )}
                  {['UNPAID', 'PENDING'].includes(expense.status) &&
                    !hasCash && (
                      <Button
                        size="mini"
                        color="danger"
                        fill="none"
                        onClick={() => setDanger({ action: 'void', expense })}
                      >
                        作废
                      </Button>
                    )}
                  {expense.status === 'REFUND_PENDING' && (
                    <Button size="mini" onClick={() => setRecovering(expense)}>
                      登记追回
                    </Button>
                  )}
                  {(expense.status === 'VOID' ||
                    (expense.status === 'PAID' && expense.totalAmount === 0)) &&
                    !hasCash && (
                      <Button
                        size="mini"
                        color="danger"
                        fill="none"
                        onClick={() => setDanger({ action: 'remove', expense })}
                      >
                        删除
                      </Button>
                    )}
                </Can>
              </div>
              {detailId === expense.id && (
                <>
                  <div className="fee-section">
                    {expense.items.map((item) => (
                      <div key={item.id}>
                        <span>{item.name}</span>
                        <b>{money(item.amount)}</b>
                      </div>
                    ))}
                    <p>{expense.note}</p>
                  </div>
                  {expense.source === 'MANUAL' && (
                    <ExpenseHistory expenseId={expense.id} />
                  )}
                </>
              )}
            </div>
          );
        })}
      </section>
      <Pager
        page={page}
        pageSize={pageSize}
        total={query.data?.data.total ?? 0}
        onChange={setPage}
      />
      <ExpenseForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={refresh}
      />
      <ExpenseForm
        expense={editing}
        open={!!editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
      <ExpensePaymentSheet
        key={paying?.id ?? ''}
        expense={paying}
        onClose={() => setPaying(null)}
        onSaved={refresh}
      />
      <ExpenseRecoverySheet
        key={recovering?.id ?? ''}
        expense={recovering}
        onClose={() => setRecovering(null)}
        onSaved={refresh}
      />
      <UtilityBillSheet
        expense={utility}
        onClose={() => setUtility(null)}
        onSaved={refresh}
      />
      <ConfirmSheet
        open={!!danger}
        title={danger?.action === 'void' ? '作废应付' : '删除应付'}
        description="后端将校验当前状态和现金流，操作结果会保留在业务记录中。"
        loading={pending}
        onClose={() => setDanger(null)}
        onConfirm={() => {
          if (!danger) return;
          if (danger.action === 'void')
            voidExpense.mutate({ id: danger.expense.id });
          else remove.mutate({ id: danger.expense.id });
        }}
      />
    </ModuleLayout>
  );
}
