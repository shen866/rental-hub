import { AddOutline } from 'antd-mobile-icons';
import { Card, Button, InfiniteScroll, Toast } from 'antd-mobile';
import { useState, type ComponentProps } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  getWorkOrdersControllerListQueryKey,
  useWorkOrderMutations,
  workOrderTypeOptions,
  workOrderStatusLabels,
  WorkOrderDtoStatus,
  workOrdersControllerList,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import { getErrorMessage } from '../../lib/format';
import { workOrderCreate } from '../../lib/navigation';
import { hasPermission } from '../../lib/permissions';
import ExpenseDetailPopup from '../expenses/ExpenseDetailPopup';
import WorkOrderCard from './WorkOrderCard';
import WorkOrderDetailsPopup from './WorkOrderDetailsPopup';
import WorkOrderFilterDrawer, {
  type WorkOrderFilters,
} from './WorkOrderFilterDrawer';
import styles from './WorkOrdersPage.module.css';
import cardStyles from '../../styles/card.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 20;

/** 统一登记、流转、执行和验收所有类型的工单。 */
export default function WorkOrdersPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const desktop = useDesktopLayout();

  const [editor, setEditor] = useState<WorkOrderDto | null>(null);
  const [expenseId, setExpenseId] = useState<string | null>(null);
  const [detailOrder, orderTransition] = usePopupTarget(!expenseId && editor);
  const [detailExpenseId, expenseTransition] = usePopupTarget(expenseId);

  const canView = hasPermission(user, 'work_order:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const type = workOrderTypeOptions.find(
    ({ value }) => value === params.get('type'),
  )?.value;
  const requestedScope = params.get('scope');
  const scope =
    requestedScope === 'OPEN' || requestedScope === 'CLOSED'
      ? requestedScope
      : undefined;
  const apartmentId = canViewApartments
    ? params.get('apartmentId') || undefined
    : undefined;
  const list = useCardList(
    workOrdersControllerList,
    getWorkOrdersControllerListQueryKey,
    { type, scope, apartmentId, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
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

  const applyFilters = (filters: WorkOrderFilters) => {
    const next = new URLSearchParams(params);
    next.delete('type');
    next.delete('scope');
    next.delete('apartmentId');
    if (filters.type) next.set('type', filters.type);
    if (filters.scope) next.set('scope', filters.scope);
    if (filters.apartmentId) next.set('apartmentId', filters.apartmentId);
    setParams(next, { replace: true });
  };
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

  const stages = Object.values(WorkOrderDtoStatus).filter((stage) =>
    scope === 'OPEN'
      ? stage !== 'COMPLETED'
      : scope === 'CLOSED'
        ? stage === 'COMPLETED'
        : true,
  );
  const createCard = canCreate && (
    <div className={cardListStyles.create}>
      <Button
        size="middle"
        block={desktop}
        fill={desktop ? 'none' : 'solid'}
        shape={desktop ? 'default' : 'rounded'}
        color="primary"
        onClick={() =>
          void navigate({
            pathname: '/work-orders/new',
            search: params.toString(),
          })
        }
      >
        <AddOutline aria-hidden="true" /> 创建工单
      </Button>
    </div>
  );
  return (
    <DetailPageLayout title="工单" back="/">
      {canView && (
        <div className={layoutStyles.listFilters}>
          <WorkOrderFilterDrawer
            filters={{ type, scope, apartmentId }}
            canViewApartments={canViewApartments}
            onApply={applyFilters}
          />
        </div>
      )}
      {!canView && (
        <Card className={cardStyles.card}>
          <p className={layoutStyles.emptyHint}>
            {canCreate
              ? '当前账号可以创建工单，无法查看记录。'
              : '当前账号没有查看工单的权限。'}
          </p>
        </Card>
      )}
      {desktop && canView ? (
        <>
          <div className={styles.boardTitle}>
            <h2>工单看板</h2>
            {list.data && <span>共 {list.data.data.total} 项</span>}
          </div>
          <div className={styles.board}>
            {stages.map((stage, index) => {
              const items = orders.filter((order) => order.status === stage);
              return (
                <section className={styles.lane} key={stage} data-stage={stage}>
                  <h3>{workOrderStatusLabels[stage]}</h3>
                  <div className={`${styles.laneItems} ${cardListStyles.list}`}>
                    {index === 0 && createCard}
                    {items.map((order) => (
                      <WorkOrderCard
                        key={order.id}
                        order={order}
                        onOpen={() => openEditor(order)}
                      />
                    ))}
                    {list.isSuccess && !list.hasNextPage && !items.length && (
                      <p className={styles.laneEmpty}>
                        暂无{workOrderStatusLabels[stage]}工单
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          <AsyncContent
            loading={list.isLoading}
            error={list.data ? null : list.error}
            onRetry={() => void list.refetch()}
          >
            {null}
          </AsyncContent>
        </>
      ) : (
        <section
          className={`${layoutStyles.entityList} ${cardListStyles.list}`}
        >
          {createCard}
          {canView && (
            <AsyncContent
              loading={list.isLoading}
              error={list.data ? null : list.error}
              empty={!orders.length}
              emptyDescription="没有符合条件的工单"
              onClearFilters={
                type || scope || apartmentId
                  ? () => applyFilters({})
                  : undefined
              }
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
          pending={mutations.pending}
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
