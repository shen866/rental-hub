import ActionButton from '../components/ActionButton';
import { Toast } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  getWorkOrdersControllerListQueryKey,
  useWorkOrderMutations,
  workOrderTypeOptions,
  workOrdersControllerList,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import AsyncContent from '../components/AsyncContent';
import CardListLoader from '../components/CardListLoader';
import ModuleHeader from '../components/ModuleHeader';
import Section from '../components/Section';
import useCardList from '../hooks/useCardList';
import { getErrorMessage } from '../lib/format';
import { workOrderCreate } from '../lib/navigation';
import { hasPermission } from '../lib/permissions';
import layoutStyles from '../styles/layout.module.css';
import ExpenseDetailPopup from './expenses/ExpenseDetailPopup';
import WorkOrderCard from './work-orders/WorkOrderCard';
import WorkOrderCreatePopup from './work-orders/WorkOrderCreatePopup';
import WorkOrderDetailsPopup from './work-orders/WorkOrderDetailsPopup';
import WorkOrderFilterDrawer, {
  type WorkOrderFilters,
} from './work-orders/WorkOrderFilterDrawer';

const PAGE_SIZE = 20;

/** 统一登记、流转、执行和验收所有类型的工单。 */
export default function WorkOrdersPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'work_order:view');
  const canManage = hasPermission(user, 'work_order:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canCreate = workOrderCreate.every((permission) =>
    hasPermission(user, permission),
  );
  const [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState<'create' | WorkOrderDto | null>(null);
  const [expenseId, setExpenseId] = useState<string | null>(null);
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
  const orders = list.data?.data.items ?? [];

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="rental"
        right={
          canCreate && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              onClick={() => setEditor('create')}
            >
              登记工单
            </ActionButton>
          )
        }
      />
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
        <Section>
          <p className={layoutStyles.emptyHint}>
            {canCreate
              ? '当前账号可以登记工单，无法查看记录。'
              : '当前账号没有查看工单的权限。'}
          </p>
        </Section>
      )}
      {canView && (
        <AsyncContent
          loading={list.isLoading}
          error={list.data ? null : list.error}
          empty={!orders.length}
          emptyDescription="没有符合条件的工单。"
          onRetry={() => void list.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {orders.map((order) => (
              <WorkOrderCard
                key={order.id}
                order={order}
                onOpen={() => setEditor(order)}
              />
            ))}
          </div>
          <CardListLoader query={list} />
        </AsyncContent>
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
      {editor && editor !== 'create' && (
        <WorkOrderDetailsPopup
          order={editor}
          canManage={canManage}
          canViewExpenses={hasPermission(user, 'expense:view')}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onOpenExpense={() => setExpenseId(editor.expenseId ?? null)}
          onAction={(action, fields) => {
            if (mutations.pending) return;
            const id = editor.id;
            if (action === 'transfer' && fields?.assigneeId)
              mutations.transfer.mutate({
                id,
                data: { assigneeId: fields.assigneeId },
              });
            else if (action === 'complete')
              mutations.complete.mutate({ id, data: fields?.completion ?? {} });
            else if (action === 'accept') mutations.accept.mutate({ id });
          }}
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
