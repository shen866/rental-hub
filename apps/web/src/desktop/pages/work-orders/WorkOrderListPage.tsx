import { useState } from 'react';
import { Alert, App, Button, Segmented, Select, Space } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import {
  useWorkOrderMutations,
  useWorkOrdersControllerList,
  workOrderTypeOptions,
  type WorkOrderAction,
  type WorkOrderDto,
  type WorkOrdersControllerListScope,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { PageCard, PageHeader } from '../../components';
import { DEFAULT_PAGE_SIZE } from '../../constants/pagination';
import { useErrorMessage } from '../../lib/http';
import WorkOrderActionModal from './WorkOrderActionModal';
import WorkOrderCreateModal from './WorkOrderCreateModal';
import WorkOrderTable from './WorkOrderTable';

type TypeFilter = WorkOrderDto['type'] | 'ALL';
type ScopeFilter = WorkOrdersControllerListScope | 'ALL';
type Editor =
  { mode: 'create' } | { mode: 'assign' | 'complete'; order: WorkOrderDto };

const typeFilters: { value: TypeFilter; label: string }[] = [
  { value: 'ALL', label: '全部类型' },
  ...workOrderTypeOptions,
];
const scopeFilters: { value: ScopeFilter; label: string }[] = [
  { value: 'ALL', label: '全部状态' },
  { value: 'OPEN', label: '待处理' },
  { value: 'CLOSED', label: '已结束' },
];

/** 一个工单台账，统一筛选、登记和办理维修、保洁、装修。 */
export default function WorkOrderListPage() {
  const { message } = App.useApp();
  const onError = useErrorMessage();
  const { user } = useAuth();
  const permissions = user?.role?.permissions ?? [];
  const has = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
  const canView = has('work_order:view');
  const canManage = has('work_order:manage');
  const canCreate = canManage && has('room:view');
  const canCreateRenovation = canCreate && has('apartment:view');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [type, setType] = useState<TypeFilter>('ALL');
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const query = useWorkOrdersControllerList(
    {
      page,
      pageSize,
      type: type === 'ALL' ? undefined : type,
      scope: scope === 'ALL' ? undefined : scope,
    },
    { query: { enabled: canView } },
  );
  const mutations = useWorkOrderMutations({
    onSuccess: (text) => {
      void message.success(text);
      setEditor(null);
    },
    onError,
  });
  const handleAction = (action: WorkOrderAction, order: WorkOrderDto) => {
    if (mutations.pending) return;
    if (
      action === 'assign' ||
      (action === 'complete' && order.type !== 'RENOVATION')
    )
      setEditor({ mode: action, order });
    else if (action === 'start') mutations.start.mutate({ id: order.id });
    else if (action === 'cancel') mutations.cancel.mutate({ id: order.id });
    else mutations.complete.mutate({ id: order.id, data: {} });
  };
  const results = query.data?.data;
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil((results?.total ?? 0) / pageSize)),
  );
  if (results && currentPage !== page) setPage(currentPage);

  return (
    <div>
      <PageHeader
        title="工单"
        sub="集中登记和跟进维修、保洁与装修。"
        actions={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setEditor({ mode: 'create' })}
            >
              登记工单
            </Button>
          )
        }
      />
      <PageCard>
        {canView ? (
          <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
            <Space wrap>
              <Segmented<TypeFilter>
                aria-label="工单类型"
                options={typeFilters}
                value={type}
                onChange={(value) => {
                  setType(value);
                  setPage(1);
                }}
              />
              <Select<ScopeFilter>
                aria-label="工单状态"
                options={scopeFilters}
                value={scope}
                onChange={(value) => {
                  setScope(value);
                  setPage(1);
                }}
              />
            </Space>
            {query.isError ? (
              <Alert
                type="error"
                showIcon
                title="工单加载失败"
                action={
                  <Button onClick={() => void query.refetch()}>重试</Button>
                }
              />
            ) : (
              <WorkOrderTable
                orders={results?.items ?? []}
                page={page}
                pageSize={pageSize}
                total={results?.total ?? 0}
                loading={query.isLoading}
                pending={mutations.pending}
                canManage={canManage}
                canViewBills={has('bill:view')}
                canViewExpenses={has('expense:view')}
                onPage={(next, size) => {
                  setPage(next);
                  setPageSize(size);
                }}
                onAction={handleAction}
              />
            )}
          </Space>
        ) : (
          <Alert
            type="info"
            title={
              canCreate
                ? '当前账号可以登记工单，无法查看记录。'
                : '当前账号没有查看工单的权限。'
            }
          />
        )}
      </PageCard>
      {editor?.mode === 'create' && (
        <WorkOrderCreateModal
          initialType={
            type === 'ALL' || (type === 'RENOVATION' && !canCreateRenovation)
              ? 'REPAIR'
              : type
          }
          canCreateRenovation={canCreateRenovation}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onSubmit={(data) => mutations.create.mutate({ data })}
        />
      )}
      {editor && editor.mode !== 'create' && (
        <WorkOrderActionModal
          mode={editor.mode}
          order={editor.order}
          pending={mutations.pending}
          onClose={() => setEditor(null)}
          onAssign={(assignee) =>
            mutations.assign.mutate({ id: editor.order.id, data: { assignee } })
          }
          onComplete={(data) =>
            mutations.complete.mutate({ id: editor.order.id, data })
          }
        />
      )}
    </div>
  );
}
