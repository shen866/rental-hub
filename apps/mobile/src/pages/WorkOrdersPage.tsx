import ModuleHeader from '../components/ModuleHeader';
import { Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../components/FieldControls';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  useWorkOrdersControllerAssign,
  useWorkOrdersControllerCancel,
  useWorkOrdersControllerComplete,
  useWorkOrdersControllerCreate,
  useWorkOrdersControllerList,
  type WorkOrder,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import EntityCard from '../components/EntityCard';
import Section from '../components/Section';
import StatusTag from '../components/StatusTag';
import { formatDateTime, formatMoney, getErrorMessage } from '../lib/format';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import WorkOrderRoomField from './work-orders/WorkOrderRoomField';
import layoutStyles from '../styles/layout.module.css';
import metricStyles from '../styles/metric.module.css';
import popupStyles from '../styles/popup.module.css';
import recordStyles from '../styles/record.module.css';

type EditorMode = 'create' | 'assign' | 'complete' | null;

const statusLabels: Record<string, string> = {
  REPORTED: '待派单',
  ASSIGNED: '待完工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};

/** 工单办理：登记、派单、完工费用归属和取消。 */
export default function WorkOrdersPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'work_order:view');
  const canManage = hasPermission(user, 'work_order:manage');
  const canViewRooms = hasPermission(user, 'room:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewExpenses = hasPermission(user, 'expense:view');
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<EditorMode>(null);
  const [selected, setSelected] = useState<WorkOrder | null>(null);
  const query = useWorkOrdersControllerList(undefined, {
    query: { enabled: canView },
  });
  const refresh = async () => {
    await queryClient.invalidateQueries();
    setMode(null);
    setSelected(null);
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const create = useWorkOrdersControllerCreate({
    mutation: { onSuccess: refresh, onError },
  });
  const assign = useWorkOrdersControllerAssign({
    mutation: { onSuccess: refresh, onError },
  });
  const complete = useWorkOrdersControllerComplete({
    mutation: { onSuccess: refresh, onError },
  });
  const cancel = useWorkOrdersControllerCancel({
    mutation: { onSuccess: refresh, onError },
  });
  const items = query.data?.data ?? [];
  const open = (next: EditorMode, order?: WorkOrder) => {
    setSelected(order ?? null);
    setMode(next);
  };
  const submit = (values: Record<string, string | string[]>) => {
    if (mode === 'create') {
      create.mutate({
        data: {
          roomId: (values.roomId as string[] | undefined)?.[0] ?? '',
          type: ((values.type as string[] | undefined)?.[0] ?? 'REPAIR') as
            'REPAIR' | 'CLEANING',
          description: values.description as string,
          ...(values.assignee ? { assignee: values.assignee as string } : {}),
        },
      });
    }
    if (mode === 'assign' && selected) {
      assign.mutate({
        id: selected.id,
        data: { assignee: values.assignee as string },
      });
    }
    if (mode === 'complete' && selected) {
      complete.mutate({
        id: selected.id,
        data: {
          cost: Number(values.cost ?? 0),
          costBearer: ((values.costBearer as string[] | undefined)?.[0] ??
            'LANDLORD') as 'LANDLORD' | 'TENANT',
        },
      });
    }
  };
  const pending =
    create.isPending ||
    assign.isPending ||
    complete.isPending ||
    cancel.isPending;

  if (!canView) {
    return (
      <div className={layoutStyles.page}>
        <ModuleHeader module="rental" />
        <Section>
          {canManage && canViewRooms ? (
            <>
              <p className={layoutStyles.emptyHint}>
                当前账号可登记工单，但没有查看已有工单的权限。
              </p>
              <Button color="primary" onClick={() => open('create')}>
                登记工单
              </Button>
            </>
          ) : (
            <p className={layoutStyles.emptyHint}>
              {canManage
                ? '登记工单还需要房间查看权限。'
                : '当前账号没有查看工单的权限。'}
            </p>
          )}
        </Section>
        <Popup
          visible={mode !== null}
          onClose={() => open(null)}
          onMaskClick={() => open(null)}
          showCloseButton
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>登记工单</h2>
            <Form
              key={mode ?? 'closed'}
              onFinish={submit}
              footer={
                <Button block type="submit" color="primary" loading={pending}>
                  保存
                </Button>
              }
            >
              <Form.Item
                name="roomId"
                label="房间"
                rules={[{ required: true }]}
              >
                <WorkOrderRoomField />
              </Form.Item>
              <Form.Item name="type" label="类型">
                <Selector
                  options={[
                    { label: '维修', value: 'REPAIR' },
                    { label: '保洁', value: 'CLEANING' },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="description"
                label="问题描述"
                rules={[{ required: true }]}
              >
                <Input placeholder="描述维修或保洁事项" />
              </Form.Item>
              <Form.Item name="assignee" label="执行人">
                <Input placeholder="可选" />
              </Form.Item>
            </Form>
          </div>
        </Popup>
      </div>
    );
  }

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          <span className={metricStyles.metricLabel}>{items.length} 条</span>
          {canManage && canViewRooms && (
            <Button size="small" color="primary" onClick={() => open('create')}>
              登记工单
            </Button>
          )}
        </div>
        {canManage && !canViewRooms && (
          <p className={layoutStyles.emptyHint}>
            登记工单还需要房间查看权限，当前账号仍可处理已有工单。
          </p>
        )}
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!items.length}
          emptyDescription="登记 → 派单 → 完工 → 费用归属。费用可由经营方或租客承担。"
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {items.map((order) => (
              <EntityCard
                key={order.id}
                title={`${order.room.apartment?.name ?? ''} · ${order.room.roomNo}`}
                subtitle={`${order.type === 'REPAIR' ? '维修' : '保洁'} · ${order.description}`}
                status={
                  <StatusTag
                    status={order.status}
                    label={statusLabels[order.status] ?? order.status}
                  />
                }
                ariaLabel={`工单 ${order.description}`}
                opensDialog
                onClick={() => setSelected(order)}
                actions={
                  (Boolean(order.billId && canViewBills) ||
                    Boolean(order.expenseId && canViewExpenses)) && (
                    <>
                      {order.billId && canViewBills && (
                        <Button
                          size="small"
                          fill="outline"
                          onClick={() =>
                            void navigate(`/bills?billId=${order.billId}`)
                          }
                        >
                          查看关联应收账单
                        </Button>
                      )}
                      {order.expenseId && canViewExpenses && (
                        <Button
                          size="small"
                          fill="outline"
                          onClick={() =>
                            void navigate(
                              `/expenses?expenseId=${order.expenseId}`,
                            )
                          }
                        >
                          查看关联应付费用
                        </Button>
                      )}
                    </>
                  )
                }
              >
                <div className={recordStyles.recordRowDescription}>
                  {order.assignee ? `执行人：${order.assignee} · ` : ''}
                  {formatDateTime(order.createdAt)}
                </div>
                {order.status === 'COMPLETED' && (
                  <div className={recordStyles.recordRowDescription}>
                    费用 {formatMoney(order.cost)} · 承担方{' '}
                    {order.costBearer === 'TENANT' ? '租客' : '经营方'}
                  </div>
                )}
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
      </div>
      <Popup
        visible={mode !== null}
        onClose={() => open(null)}
        onMaskClick={() => open(null)}
        showCloseButton
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>
            {mode === 'create'
              ? '登记工单'
              : mode === 'assign'
                ? '派单'
                : '登记完工'}
          </h2>
          <Form
            key={mode ?? 'closed'}
            initialValues={
              mode === 'complete'
                ? {
                    cost: String(selected?.cost ?? 0),
                    costBearer: ['LANDLORD'],
                  }
                : { type: ['REPAIR'] }
            }
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={pending}
                disabled={pending}
              >
                确认
              </Button>
            }
          >
            {mode === 'create' && (
              <>
                <Form.Item
                  name="roomId"
                  label="房间"
                  rules={[{ required: true }]}
                >
                  <WorkOrderRoomField />
                </Form.Item>
                <Form.Item name="type" label="类型">
                  <Selector
                    options={[
                      { label: '维修', value: 'REPAIR' },
                      { label: '保洁', value: 'CLEANING' },
                    ]}
                    columns={2}
                  />
                </Form.Item>
                <Form.Item
                  name="description"
                  label="事项说明"
                  rules={[{ required: true }]}
                >
                  <Input />
                </Form.Item>
              </>
            )}
            {(mode === 'create' || mode === 'assign') && (
              <Form.Item
                name="assignee"
                label="执行人"
                rules={mode === 'assign' ? [{ required: true }] : []}
              >
                <Input />
              </Form.Item>
            )}
            {mode === 'complete' && (
              <>
                <Form.Item name="cost" label="完工费用">
                  <Input type="number" inputMode="decimal" />
                </Form.Item>
                <Form.Item name="costBearer" label="费用承担方">
                  <Selector
                    options={[
                      { label: '经营方', value: 'LANDLORD' },
                      { label: '租客', value: 'TENANT' },
                    ]}
                    columns={2}
                  />
                </Form.Item>
              </>
            )}
          </Form>
        </div>
      </Popup>
      {selected && mode === null && (
        <Popup
          visible
          onClose={() => setSelected(null)}
          onMaskClick={() => setSelected(null)}
          showCloseButton
          bodyClassName={`${popupStyles.bottomSheetBody}`}
          destroyOnClose
        >
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>工单操作</h2>
            <p>
              {selected.room.apartment?.name} · {selected.room.roomNo} ·{' '}
              {selected.description}
            </p>
            <div className={layoutStyles.inlineActions}>
              {canManage && selected.status === 'REPORTED' && (
                <Button
                  color="primary"
                  onClick={() => open('assign', selected)}
                >
                  派单
                </Button>
              )}
              {canManage && selected.status === 'ASSIGNED' && (
                <Button
                  color="primary"
                  onClick={() => open('complete', selected)}
                >
                  登记完工
                </Button>
              )}
              {canManage &&
                (selected.status === 'REPORTED' ||
                  selected.status === 'ASSIGNED') && (
                  <Button
                    color="danger"
                    fill="outline"
                    loading={cancel.isPending}
                    disabled={cancel.isPending}
                    onClick={async () => {
                      if (await Dialog.confirm({ content: '确认取消该工单？' }))
                        cancel.mutate({ id: selected.id });
                    }}
                  >
                    取消工单
                  </Button>
                )}
            </div>
          </div>
        </Popup>
      )}
    </div>
  );
}
