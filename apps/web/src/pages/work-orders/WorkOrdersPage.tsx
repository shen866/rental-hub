import usePageState from '../../hooks/usePageState';
import { useQueryClient } from '@tanstack/react-query';
import { AddOutline } from 'antd-mobile-icons';
import { Card, Button, InfiniteScroll, Tabs, Toast } from 'antd-mobile';
import { useState, type ComponentProps } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  getWorkOrdersControllerListQueryKey,
  useWorkOrderMutations,
  useWorkOrdersControllerRemove,
  workOrderTypeOptions,
  workOrderStatusLabels,
  WorkOrderDtoStatus,
  workOrdersControllerList,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import { getErrorMessage } from '../../lib/format';
import { workOrderCreate } from '../../lib/navigation';
import { hasPermission } from '../../lib/permissions';
import ExpenseDetailPopup from '../expenses/detail/ExpenseDetailPopup';
import WorkOrderCard from './WorkOrderCard';
import WorkOrderDetailsPopup from './WorkOrderDetailsPopup';
import WorkOrderFilterDrawer, {
  type WorkOrderFilters,
} from './WorkOrderFilterDrawer';

const PAGE_SIZE = 20;

/** 统一登记、流转、执行和验收所有类型的工单。 */
export default function WorkOrdersPage() {
  const [params] = useSearchParams();
  const { user, apartment } = useAuth();
  const navigate = useBusinessNavigate();
  const desktop = useDesktopLayout();
  const cache = useQueryClient();
  const [filters, setFilters] = usePageState<
    WorkOrderFilters & { scope?: 'OPEN' | 'CLOSED' }
  >('filters', () => {
    const scope = params.get('scope');
    return {
      type: workOrderTypeOptions.find(
        ({ value }) => value === params.get('type'),
      )?.value,
      scope: scope === 'OPEN' || scope === 'CLOSED' ? scope : undefined,
      apartmentId: params.get('apartmentId') || undefined,
    };
  });

  const [editor, setEditor] = useState<WorkOrderDto | null>(null);
  const [expenseId, setExpenseId] = useState<string | null>(null);
  const [detailOrder, orderTransition] = usePopupTarget(!expenseId && editor);
  const [detailExpenseId, expenseTransition] = usePopupTarget(expenseId);

  const canView = hasPermission(user, 'work_order:view');
  const canViewApartments = !apartment && hasPermission(user, 'apartment:view');
  const { type, scope } = filters;
  const apartmentId = canViewApartments ? filters.apartmentId : undefined;
  const list = useCardList(
    workOrdersControllerList,
    getWorkOrdersControllerListQueryKey,
    { type, scope, apartmentId, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const remove = useWorkOrdersControllerRemove({
    mutation: {
      onSuccess: async () => {
        setEditor(null);
        Toast.show({ icon: 'success', content: '工单已删除' });
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const mutations = useWorkOrderMutations({
    onSuccess: (content) => {
      setEditor(null);
      Toast.show({ icon: 'success', content });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });

  const orders = list.data?.data.items ?? [];
  const canManage = hasPermission(user, 'work_order:manage');
  const canCreate = workOrderCreate.every((permission) =>
    hasPermission(user, permission),
  );

  function openCreateForm() {
    const search = new URLSearchParams();
    if (type) search.set('type', type);
    if (apartmentId) search.set('apartmentId', apartmentId);
    void navigate({ pathname: '/work-orders/new', search: search.toString() });
  }
  function openEditor(next: WorkOrderDto) {
    if (mutations.pending) return;
    setExpenseId(null);
    setEditor(next);
  }

  /** 将详情弹层的操作提交给当前工单，提交期间忽略重复操作。 */
  const handleAction: ComponentProps<
    typeof WorkOrderDetailsPopup
  >['onAction'] = (action, fields) => {
    if (!editor || mutations.pending) return;
    const id = editor.id;
    if (action === 'transfer' && fields?.assigneeId)
      mutations.transfer.mutate({
        id,
        data: { assigneeId: fields.assigneeId },
      });
    else if (action === 'complete' && fields?.completion)
      mutations.complete.mutate({ id, data: fields.completion });
    else if (action === 'accept') mutations.accept.mutate({ id });
  };

  const filtered = Boolean(type || scope || apartmentId);
  const stages = Object.values(WorkOrderDtoStatus).filter((stage) =>
    scope === 'OPEN'
      ? stage !== 'COMPLETED'
      : scope === 'CLOSED'
        ? stage === 'COMPLETED'
        : true,
  );
  return (
    <DetailPageLayout inShell title="工单" back="/dashboard">
      {(canView || canCreate) && (
        <div className="flex flex-wrap items-center gap-2">
          {canView && (
            <Tabs
              className="content-tabs min-w-0 max-lg:flex-1 max-lg:basis-48"
              aria-label="工单状态"
              activeLineMode="fixed"
              activeKey={scope ?? 'ALL'}
              onChange={(value) =>
                setFilters({
                  ...filters,
                  scope:
                    value === 'OPEN' || value === 'CLOSED' ? value : undefined,
                })
              }
            >
              <Tabs.Tab className="tab-item" key="ALL" title="全部工单" />
              <Tabs.Tab className="tab-item" key="OPEN" title="未完成" />
              <Tabs.Tab className="tab-item" key="CLOSED" title="已完成" />
            </Tabs>
          )}
          {canCreate && (
            <Button
              className="shrink-0 whitespace-nowrap max-[360px]:w-full"
              color="primary"
              onClick={openCreateForm}
            >
              <AddOutline aria-hidden="true" /> 创建工单
            </Button>
          )}
        </div>
      )}
      {canView && (
        <WorkOrderFilterDrawer
          filters={{ type, apartmentId }}
          canViewApartments={canViewApartments}
          onApply={(next) => setFilters({ ...next, scope })}
        />
      )}
      {!canView && (
        <Card className="card-frame">
          <p className="supporting-text">
            {canCreate
              ? '当前账号可以创建工单，无法查看记录。'
              : '当前账号没有查看工单的权限。'}
          </p>
        </Card>
      )}
      {desktop && canView && orders.length > 0 ? (
        <>
          <div className="flex items-baseline justify-between [&_span]:text-muted [&_span]:text-ui-meta">
            <h2>工单看板</h2>
            {list.data && <span>共 {list.data.data.total} 项</span>}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,245px),1fr))] [align-items:start] gap-3">
            {stages.map((stage) => {
              const items = orders.filter((order) => order.status === stage);
              return (
                <section
                  className="min-w-0 p-3 [background:color-mix(in_srgb,var(--surface)_62%,var(--page-bg))]
                    rounded-ui-card border border-solid border-line [&>h3]:flex [&>h3]:items-center [&>h3]:gap-2
                    [&>h3]:[margin:var(--space-2)_0_var(--space-16)] [&>h3::before]:content-['']
                    [&>h3::before]:w-2 [&>h3::before]:h-2 [&>h3::before]:rounded-[50%] [&>h3::before]:bg-primary
                    [&[data-stage=PENDING\_ACCEPTANCE]>h3::before]:[background:var(--adm-color-warning)]
                    [&[data-stage=COMPLETED]>h3::before]:[background:var(--adm-color-success)]"
                  key={stage}
                  data-stage={stage}
                >
                  <h3>{workOrderStatusLabels[stage]}</h3>
                  <div className="grid gap-2 card-grid-feedback">
                    {items.map((order) => (
                      <WorkOrderCard
                        key={order.id}
                        order={order}
                        onOpen={() => openEditor(order)}
                      />
                    ))}
                    {list.isSuccess && !list.hasNextPage && !items.length && (
                      <p className="text-muted text-ui-meta py-4 px-1">
                        暂无{workOrderStatusLabels[stage]}工单
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <section className="card-grid card-grid-feedback">
          {canView && (
            <AsyncContent
              loading={list.isLoading}
              error={list.data ? null : list.error}
              empty={!orders.length}
              emptyDescription={filtered ? '没有符合条件的工单' : '暂无工单'}
              emptyHint={
                !filtered && canCreate
                  ? '使用上方「创建工单」安排维修、保洁或装修'
                  : undefined
              }
              onClear={filtered ? () => setFilters({}) : undefined}
              onRetry={() => void list.refetch()}
            >
              {orders.map((order) => (
                <WorkOrderCard
                  key={order.id}
                  order={order}
                  onOpen={() => openEditor(order)}
                />
              ))}
            </AsyncContent>
          )}
        </section>
      )}

      {canView && !!list.data?.data.items.length && (
        <InfiniteScroll
          key={list.listKey}
          hasMore={list.hasNextPage}
          loadMore={list.loadMore}
        />
      )}
      {detailOrder && (
        <WorkOrderDetailsPopup
          key={detailOrder.id}
          order={detailOrder}
          transition={orderTransition}
          canManage={canManage}
          canAccept={hasPermission(user, 'work_order:accept')}
          canViewExpenses={hasPermission(user, 'expense:view')}
          pending={mutations.pending || remove.isPending}
          onDelete={
            hasPermission(user, 'data:purge')
              ? () => remove.mutate({ id: detailOrder.id })
              : undefined
          }
          onClose={() => setEditor(null)}
          onOpenExpense={() => setExpenseId(detailOrder.expenseId ?? null)}
          onAction={handleAction}
        />
      )}
      {detailExpenseId && (
        <ExpenseDetailPopup
          expenseId={detailExpenseId}
          transition={expenseTransition}
          onClose={() => setExpenseId(null)}
        />
      )}
    </DetailPageLayout>
  );
}
