import { AddOutline } from 'antd-mobile-icons';
import { Card, Button, InfiniteScroll, Toast } from 'antd-mobile';
import { useState, type ComponentProps } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  getWorkOrdersControllerListQueryKey,
  useWorkOrderMutations,
  workOrderTypeOptions,
  workOrdersControllerList,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import ModuleHeader from '../../layout/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import { getErrorMessage } from '../../lib/format';
import { workOrderCreate } from '../../lib/navigation';
import { hasPermission } from '../../lib/permissions';
import ExpenseDetailPopup from '../expenses/ExpenseDetailPopup';
import WorkOrderCard from './WorkOrderCard';
import WorkOrderCreatePopup from './WorkOrderCreatePopup';
import WorkOrderDetailsPopup from './WorkOrderDetailsPopup';
import WorkOrderFilterDrawer, {
  type WorkOrderFilters,
} from './WorkOrderFilterDrawer';
import cardStyles from '../../styles/card.module.css';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 20;

/** 统一登记、流转、执行和验收所有类型的工单。 */
export default function WorkOrdersPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const desktop = useDesktopLayout();

  const [editor, setEditor] = useState<'create' | WorkOrderDto | null>(null);
  const [expenseId, setExpenseId] = useState<string | null>(null);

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
  function openEditor(next: WorkOrderDto | 'create') {
    if (mutations.pending) return;
    setExpenseId(null);
    setEditor(next);
  }

  /** 将详情弹层的操作提交给当前工单，提交期间忽略重复操作。 */
  const handleAction: ComponentProps<
    typeof WorkOrderDetailsPopup
  >['onAction'] = (action, fields) => {
    if (!editor || editor === 'create' || mutations.pending) return;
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

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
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
              ? '当前账号可以登记工单，无法查看记录。'
              : '当前账号没有查看工单的权限。'}
          </p>
        </Card>
      )}
      <section className={`${layoutStyles.entityList} ${cardListStyles.list}`}>
        {canCreate && (
          <div className={cardListStyles.create}>
            <Button
              size={desktop ? 'small' : 'middle'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() => openEditor('create')}
            >
              <AddOutline aria-hidden="true" /> 登记工单
            </Button>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={list.isLoading}
            error={list.data ? null : list.error}
            empty={!orders.length}
            emptyDescription="没有符合条件的工单。"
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
      {canView && !!list.data?.data.items.length && (
        <InfiniteScroll
          key={list.listKey}
          hasMore={list.hasNextPage}
          loadMore={list.loadMore}
        />
      )}
      {editor === 'create' && (
        <WorkOrderCreatePopup
          initialType={type ?? 'REPAIR'}
          initialApartmentId={apartmentId}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onSubmit={(data) => mutations.create.mutate({ data })}
        />
      )}
      {editor && editor !== 'create' && !expenseId && (
        <WorkOrderDetailsPopup
          key={editor.id}
          order={editor}
          canManage={canManage}
          canAccept={hasPermission(user, 'work_order:accept')}
          canViewExpenses={hasPermission(user, 'expense:view')}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onOpenExpense={() => setExpenseId(editor.expenseId ?? null)}
          onAction={handleAction}
        />
      )}
      {expenseId && (
        <ExpenseDetailPopup
          expenseId={expenseId}
          onClose={() => setExpenseId(null)}
        />
      )}
    </div>
  );
}
