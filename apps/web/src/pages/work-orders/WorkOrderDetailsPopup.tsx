import { confirmDeletion } from '../../lib/confirm-deletion';
import { BillOutline, CheckOutline, SendOutline } from 'antd-mobile-icons';
import { Input, Button, Tag, Dialog } from 'antd-mobile';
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
import Form from '../../components/Form';
import DescriptionList from '../../components/DescriptionList/DescriptionList';
import type { PopupTransition } from '../../hooks/usePopupTarget';
import { mobileStatusColor } from '../../lib/status-color';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import PickerField from '../../components/PickerField/PickerField';
import { formatDateTime, formatMoney } from '../../lib/format';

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
  onDelete,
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
  onDelete?: () => void;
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

  async function handleDelete() {
    if (pending) return;
    if (
      await confirmDeletion(
        `永久删除这条${workOrderTypeLabels[order.type]}工单？`,
        '工单及由它生成的应付、付款和冲正记录将一起删除，无法恢复。',
      )
    )
      onDelete?.();
  }

  return (
    <FullPageTaskLayout
      {...transition}
      label="工单详情"
      onClose={pending ? undefined : onClose}
    >
      <div className="flex flex-col gap-3">
        <header className="record-heading">
          <h2>{workOrderTypeLabels[order.type]}工单</h2>
          <Tag
            className="status-tag"
            color={mobileStatusColor(order.status)}
            fill="outline"
          >
            {workOrderStatusLabels[order.status] ?? order.status}
          </Tag>
        </header>
        <p className="break-words">{order.description}</p>
        <section className="border-t border-line pt-3">
          <h3>执行信息</h3>
          <DescriptionList
            layout="rows"
            items={[
              {
                label: '公寓与房间',
                value: [
                  order.apartment.name,
                  order.rooms.map(({ roomNo }) => roomNo).join('、'),
                ]
                  .filter(Boolean)
                  .join(' · '),
              },
              { label: '执行负责人', value: order.assignee ?? '未指派' },
              {
                label: '预期完成',
                value: formatDateTime(order.expectedCompletionAt),
              },
              {
                label: '出租影响',
                value: order.affectsRental ? '影响出租' : '不影响出租',
              },
              { label: '登记时间', value: formatDateTime(order.createdAt) },
            ]}
          />
        </section>
        {order.status !== 'IN_PROGRESS' && (
          <section className="border-t border-line pt-3">
            <h3>验收与支出</h3>
            <DescriptionList
              layout="rows"
              items={[
                ...(order.status === 'PENDING_ACCEPTANCE'
                  ? [{ label: '验收负责人', value: order.createdByName }]
                  : []),
                {
                  label: '工单支出',
                  valueClassName: 'text-expense',
                  value: formatMoney(order.cost),
                },
              ]}
            />
            {order.expenseId && canViewExpenses && (
              <div className="flex justify-end">
                <Button fill="outline" size="small" onClick={onOpenExpense}>
                  <BillOutline aria-hidden="true" />
                  应付费用
                </Button>
              </div>
            )}
          </section>
        )}
        {formMode ? (
          <Form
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
            footer={
              <Form.Submit
                size="small"

                color="primary"
                loading={pending}
                disabled={pending}
              >
                <CheckOutline aria-hidden="true" />
                {workOrderActions[formMode]}
              </Form.Submit>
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
                <Input className="field-input" inputMode="decimal" />
              </Form.Item>
            )}
          </Form>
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
        {onDelete && !formMode && (
          <Button
            size="middle"
            fill="solid"
            block
            color="danger"
            disabled={pending}
            onClick={() => void handleDelete()}
          >
            删除工单
          </Button>
        )}
      </div>
    </FullPageTaskLayout>
  );
}
