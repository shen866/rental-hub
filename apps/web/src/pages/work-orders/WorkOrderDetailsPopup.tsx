import SheetForm from '../../components/SheetForm';
import ResponsivePopup from '../../components/ResponsivePopup';
import ActionButton from '../../components/ActionButton';
import { BillOutline, CheckOutline, SendOutline } from 'antd-mobile-icons';
import PickerField from '../../components/PickerField';
import { Dialog, Form } from 'antd-mobile';
import { useState } from 'react';
import {
  canTransferWorkOrder,
  getWorkOrderAction,
  useUsersControllerListOptions,
  workOrderActions,
  workOrderStatusLabels,
  workOrderTypeLabels,
  type CompleteWorkOrderDto,
  type WorkOrderAction,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { Input } from '../../components/FieldControls';
import StatusTag from '../../components/StatusTag';
import { formatDateTime, formatMoney } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';

type Values = {
  assigneeId?: string[];
  cost?: string;
};

/** 在详情内完成负责人流转、执行提交和验收。 */
export default function WorkOrderDetailsPopup({
  order,
  canManage,
  canAccept,
  canViewExpenses,
  pending,
  onClose,
  onOpenExpense,
  onAction,
}: {
  order: WorkOrderDto;
  canManage: boolean;
  canAccept: boolean;
  canViewExpenses: boolean;
  pending: boolean;
  onClose: () => void;
  onOpenExpense: () => void;
  onAction: (
    action: WorkOrderAction,
    values?: { assigneeId?: string; completion?: CompleteWorkOrderDto },
  ) => void;
}) {
  const [form] = Form.useForm<Values>();
  const [formMode, setFormMode] = useState<'transfer' | 'complete' | null>(
    null,
  );
  const members = useUsersControllerListOptions();
  const action = (order.status === 'PENDING_ACCEPTANCE' ? canAccept : canManage)
    ? getWorkOrderAction(order.status)
    : undefined;

  const accept = async () => {
    if (pending) return;
    if (
      await Dialog.confirm({
        title: '验收通过',
        content: '确认事项已经解决，验收后工单将进入已完成。',
      })
    )
      onAction('accept');
  };

  return (
    <ResponsivePopup
      formLayout
      detail
      label="工单详情"
      onClose={pending ? undefined : onClose}
    >
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.inlineActions}>
          <strong>{workOrderTypeLabels[order.type]}工单</strong>
          <StatusTag
            status={order.status}
            label={workOrderStatusLabels[order.status]}
          />
        </div>
        <p>{order.description}</p>
        <div className={layoutStyles.emptyHint}>
          <div>
            {order.apartment.name} ·
            {order.rooms.map(({ roomNo }) => roomNo).join('、')}
          </div>
          <div>执行负责人：{order.assignee ?? '未指派'}</div>
          <div>预期完成：{formatDateTime(order.expectedCompletionAt)}</div>
          <div>{order.affectsRental ? '影响出租' : '不影响出租'}</div>
          <div>登记时间：{formatDateTime(order.createdAt)}</div>
          {order.status === 'PENDING_ACCEPTANCE' && (
            <div>验收负责人：{order.createdByName}</div>
          )}
          {order.status !== 'IN_PROGRESS' && (
            <div className={layoutStyles.inlineActions}>
              <span>工单支出：{formatMoney(order.cost)}</span>
              {order.expenseId && canViewExpenses && (
                <ActionButton
                  icon={<BillOutline />}
                  fill="outline"
                  size="mini"
                  onClick={onOpenExpense}
                >
                  应付费用
                </ActionButton>
              )}
            </div>
          )}
        </div>
        {formMode ? (
          <SheetForm
            form={form}
            initialValues={{
              assigneeId: order.assigneeId ? [order.assigneeId] : [],
              cost: order.cost == null ? undefined : String(order.cost),
            }}
            onFinish={({ assigneeId, cost }: Values) => {
              if (pending) return;
              if (formMode === 'transfer')
                onAction('transfer', { assigneeId: assigneeId?.[0] });
              else
                onAction('complete', {
                  completion: { cost: Number(cost) },
                });
            }}
            submitAction={
              <ActionButton
                size="small"
                icon={<CheckOutline />}
                type="submit"
                color="primary"
                loading={pending}
                disabled={pending}
              >
                {workOrderActions[formMode]}
              </ActionButton>
            }
          >
            {formMode === 'transfer' ? (
              <Form.Item
                name="assigneeId"
                label="当前负责人"
                rules={[{ required: true }]}
              >
                <PickerField
                  title="选择负责人"
                  options={(members.data?.data ?? []).map(
                    ({ id, username }) => ({ value: id, label: username }),
                  )}
                />
              </Form.Item>
            ) : (
              <Form.Item
                name="cost"
                label="工单支出（元）"
                rules={[
                  { required: true },
                  {
                    pattern: /^\d+(\.\d{1,2})?$/,
                    message: '请输入非负金额，最多两位小数',
                  },
                ]}
              >
                <Input inputMode="decimal" />
              </Form.Item>
            )}
          </SheetForm>
        ) : (
          <>
            {action === 'complete' && (
              <ActionButton
                icon={<CheckOutline />}
                color="primary"
                block
                disabled={pending}
                onClick={() => setFormMode('complete')}
              >
                标记完成
              </ActionButton>
            )}
            {action === 'accept' && (
              <ActionButton
                icon={<CheckOutline />}
                color="primary"
                block
                disabled={pending}
                loading={pending}
                onClick={() => void accept()}
              >
                验收通过
              </ActionButton>
            )}
            {canManage && canTransferWorkOrder(order.status) && (
              <ActionButton
                icon={<SendOutline />}
                fill="outline"
                block
                disabled={pending}
                onClick={() => setFormMode('transfer')}
              >
                流转负责人
              </ActionButton>
            )}
          </>
        )}
      </div>
    </ResponsivePopup>
  );
}
