import { BillOutline, CheckOutline, SendOutline } from 'antd-mobile-icons';
import { Input, Button, Tag, Dialog, Form } from 'antd-mobile';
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
import type { PopupTransition } from '../../hooks/usePopupTarget';
import { mobileStatusColor } from '../../lib/status-color';
import SheetForm from '../../components/SheetForm';
import ResponsivePopup from '../../components/ResponsivePopup/ResponsivePopup';
import PickerField from '../../components/PickerField/PickerField';
import { formatDateTime, formatMoney } from '../../lib/format';
import fieldStyles from '../../styles/fields.module.css';
import statusStyles from '../../styles/status-tag.module.css';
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
  transition,
  onClose,
  onOpenExpense,
  onAction,
}: {
  order: WorkOrderDto;
  canManage: boolean;
  canAccept: boolean;
  canViewExpenses: boolean;
  pending: boolean;
  transition: PopupTransition;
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
      {...transition}
      formLayout
      detail
      label="工单详情"
      onClose={pending ? undefined : onClose}
    >
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.inlineActions}>
          <strong>{workOrderTypeLabels[order.type]}工单</strong>
          <Tag
            className={statusStyles.statusTag}
            color={mobileStatusColor(order.status)}
            fill="outline"
          >
            {workOrderStatusLabels[order.status] ?? order.status}
          </Tag>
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
                <Button fill="outline" size="small" onClick={onOpenExpense}>
                  <BillOutline aria-hidden="true" />
                  应付费用
                </Button>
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
              <Button
                size="small"
                type="submit"
                color="primary"
                loading={pending}
                disabled={pending}
              >
                <CheckOutline aria-hidden="true" />
                {workOrderActions[formMode]}
              </Button>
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
                <Input className={fieldStyles.fieldInput} inputMode="decimal" />
              </Form.Item>
            )}
          </SheetForm>
        ) : (
          <>
            {action === 'complete' && (
              <Button
                size="middle"
                color="primary"
                block
                disabled={pending}
                onClick={() => setFormMode('complete')}
              >
                <CheckOutline aria-hidden="true" />
                标记完成
              </Button>
            )}
            {action === 'accept' && (
              <Button
                size="middle"
                color="primary"
                block
                disabled={pending}
                loading={pending}
                onClick={() => void accept()}
              >
                <CheckOutline aria-hidden="true" />
                验收通过
              </Button>
            )}
            {canManage && canTransferWorkOrder(order.status) && (
              <Button
                size="middle"
                fill="outline"
                block
                disabled={pending}
                onClick={() => setFormMode('transfer')}
              >
                <SendOutline aria-hidden="true" />
                流转负责人
              </Button>
            )}
          </>
        )}
      </div>
    </ResponsivePopup>
  );
}
