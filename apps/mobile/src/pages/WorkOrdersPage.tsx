import { Button, Toast } from 'antd-mobile';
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
import { Selector } from '../components/FieldControls';
import ModuleHeader from '../components/ModuleHeader';
import Section from '../components/Section';
import useCardList from '../hooks/useCardList';
import { getErrorMessage } from '../lib/format';
import { hasPermission } from '../lib/permissions';
import layoutStyles from '../styles/layout.module.css';
import ExpenseDetailPopup from './expenses/ExpenseDetailPopup';
import WorkOrderApartmentPicker from './work-orders/WorkOrderApartmentPicker';
import WorkOrderCard from './work-orders/WorkOrderCard';
import WorkOrderCreatePopup from './work-orders/WorkOrderCreatePopup';
import WorkOrderDetailsPopup from './work-orders/WorkOrderDetailsPopup';

const PAGE_SIZE = 20;
const filters = [{ value: 'ALL', label: '全部' }, ...workOrderTypeOptions];
const scopes = [
  { value: 'ALL', label: '全部状态' },
  { value: 'OPEN', label: '待处理' },
  { value: 'CLOSED', label: '已结束' },
];

/** 统一浏览和处理维修、保洁及装修，保留公寓和类型链接。 */
export default function WorkOrdersPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'work_order:view');
  const canManage = hasPermission(user, 'work_order:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const canCreate = canManage && hasPermission(user, 'room:view');
  const canCreateRenovation = canCreate && canViewApartments;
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
  const updateFilter = (name: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (!value || value === 'ALL') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const orders = list.data?.data.items ?? [];

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      <Section
        title="工单"
        extra={
          canCreate && (
            <Button
              size="small"
              color="primary"
              onClick={() => setEditor('create')}
            >
              <AddOutline /> 登记工单
            </Button>
          )
        }
      >
        {canView ? (
          <div className={layoutStyles.listContent}>
            <Selector
              columns={4}
              options={filters}
              value={[type ?? 'ALL']}
              onChange={([type]) => updateFilter('type', type)}
            />
            <div className={layoutStyles.filterRow}>
              <Selector
                options={scopes}
                value={[scope ?? 'ALL']}
                onChange={([scope]) => updateFilter('scope', scope)}
              />
            </div>
            {canViewApartments && (
              <WorkOrderApartmentPicker
                value={apartmentId}
                clearable
                onChange={(id) => updateFilter('apartmentId', id)}
              />
            )}
          </div>
        ) : (
          <p className={layoutStyles.emptyHint}>
            {canCreate
              ? '当前账号可以登记工单，无法查看记录。'
              : '当前账号没有查看工单的权限。'}
          </p>
        )}
      </Section>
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
                canViewBills={hasPermission(user, 'bill:view')}
                canViewExpenses={hasPermission(user, 'expense:view')}
                onOpen={() => setEditor(order)}
                onOpenExpense={() => setExpenseId(order.expenseId ?? null)}
              />
            ))}
          </div>
          <CardListLoader query={list} />
        </AsyncContent>
      )}
      {editor === 'create' && (
        <WorkOrderCreatePopup
          initialType={
            !type || (type === 'RENOVATION' && !canCreateRenovation)
              ? 'REPAIR'
              : type
          }
          initialApartmentId={apartmentId}
          canCreateRenovation={canCreateRenovation}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onSubmit={(data) => mutations.create.mutate({ data })}
        />
      )}
      {editor && editor !== 'create' && (
        <WorkOrderDetailsPopup
          order={editor}
          canManage={canManage}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onAction={(action, fields) => {
            if (mutations.pending) return;
            const id = editor.id;
            if (action === 'assign' && fields?.assignee)
              mutations.assign.mutate({
                id,
                data: { assignee: fields.assignee },
              });
            else if (action === 'start') mutations.start.mutate({ id });
            else if (action === 'complete')
              mutations.complete.mutate({ id, data: fields?.completion ?? {} });
            else if (action === 'cancel') mutations.cancel.mutate({ id });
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
