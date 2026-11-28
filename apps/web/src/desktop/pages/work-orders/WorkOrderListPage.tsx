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
  { mode: 'create' } | { mode: 'transfer' | 'complete'; order: WorkOrderDto };

const typeFilters: { value: TypeFilter; label: string }[] = [
  { value: 'ALL', label: '全部类型' },
  ...workOrderTypeOptions,
];
const scopeFilters: { value: ScopeFilter; label: string }[] = [
  { value: 'ALL', label: '全部状态' },
  { value: 'OPEN', label: '未完成' },
  { value: 'CLOSED', label: '已完成' },
];

/** 统一登记、流转、执行和验收所有类型的工单。 */
export default function WorkOrderListPage() {
  const { message } = App.useApp();
  const onError = useErrorMessage();
  const { user } = useAuth();

  const [editor, setEditor] = useState<Editor | null>(null);
  const [type, setType] = useState<TypeFilter>('ALL');
  const [scope, setScope] = useState<ScopeFilter>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const permissions = user?.role?.permissions ?? [];

  const has = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);

  const canView = has('work_order:view');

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

  const canManage = has('work_order:manage');
  const canCreate = canManage && has('room:view') && has('apartment:view');
  const results = query.data?.data;
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil((results?.total ?? 0) / pageSize)),
  );

  const handleAction = (action: WorkOrderAction, order: WorkOrderDto) => {
    if (mutations.pending) return;
    if (action === 'transfer' || action === 'complete')
      setEditor({ mode: action, order });
    else mutations.accept.mutate({ id: order.id });
  };
  if (results && currentPage !== page) setPage(currentPage);

  const handleTypeChange = (value: TypeFilter) => {
    setType(value);
    setPage(1);
  };

  const handleScopeChange = (value: ScopeFilter) => {
    setScope(value);
    setPage(1);
  };

  const handlePageChange = (next: number, size: number) => {
    setPage(next);
    setPageSize(size);
  };

  return (
    <div>
      <PageHeader
        title="工单"
        sub="统一登记、流转、执行和验收房屋运营事项。"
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
                onChange={handleTypeChange}
              />
              <Select<ScopeFilter>
                aria-label="工单状态"
                options={scopeFilters}
                value={scope}
                onChange={handleScopeChange}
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
                canAccept={has('work_order:accept')}
                canViewExpenses={has('expense:view')}
                onPage={handlePageChange}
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
          initialType={type === 'ALL' ? 'REPAIR' : type}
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
          onTransfer={(assigneeId) =>
            mutations.transfer.mutate({
              id: editor.order.id,
              data: { assigneeId },
            })
          }
          onComplete={(data) =>
            mutations.complete.mutate({ id: editor.order.id, data })
          }
        />
      )}
    </div>
  );
}
