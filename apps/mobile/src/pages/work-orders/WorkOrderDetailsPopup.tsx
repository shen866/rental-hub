import { Button, Dialog, Form, Popup } from 'antd-mobile';
import {
  getWorkOrderAction,
  workOrderActions,
  workOrderStatusLabels,
  workOrderTypeLabels,
  type CompleteWorkOrderDto,
  type WorkOrderAction,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { Input, Selector } from '../../components/FieldControls';
import StatusTag from '../../components/StatusTag';
import { formatDate, formatDateTime, formatMoney } from '../../lib/format';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';

type Values = {
  assignee?: string;
  cost?: string;
  costBearer?: NonNullable<CompleteWorkOrderDto['costBearer']>[];
};

/** 在详情内按当前状态提供派单、开工、完工及取消。 */
export default function WorkOrderDetailsPopup({
  order,
  canManage,
  pending,
  onClose,
  onAction,
}: {
  order: WorkOrderDto;
  canManage: boolean;
  pending: boolean;
  onClose: () => void;
  onAction: (
    action: WorkOrderAction,
    values?: { assignee?: string; completion?: CompleteWorkOrderDto },
  ) => void;
}) {
  const [form] = Form.useForm<Values>();
  const inputCost = Form.useWatch<string>('cost', form);
  const action = canManage ? getWorkOrderAction(order.status) : undefined;
  const renovation = order.type === 'RENOVATION';
  const needsForm =
    action === 'assign' || (action === 'complete' && !renovation);
  const close = () => {
    if (!pending) onClose();
  };

  /** 让影响出租及不可逆的状态变更先显示确认。 */
  const confirm = async (next: WorkOrderAction) => {
    if (pending) return;
    const content =
      next === 'start'
        ? '施工期间，相关房间不可新签重叠租期。'
        : next === 'complete'
          ? '完工后解除这些房间的施工限制。'
          : '确认取消后，此工单将结束。';
    if (await Dialog.confirm({ title: workOrderActions[next], content }))
      onAction(next);
  };

  return (
    <Popup
      visible
      onClose={close}
      onMaskClick={close}
      showCloseButton={!pending}
      bodyClassName={popupStyles.bottomSheetBody}
    >
      <div
        className={popupStyles.formPopup}
        role="dialog"
        aria-modal="true"
        aria-label="工单详情"
      >
        <h2 className={popupStyles.popupTitle}>工单详情</h2>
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
              {order.apartment.name} ·{' '}
              {order.rooms.map(({ roomNo }) => roomNo).join('、')}
            </div>
            {renovation && (
              <div>
                施工日期：{formatDate(order.startDate)} 至{' '}
                {formatDate(order.endDate)}
              </div>
            )}
            {order.assignee && (
              <div>
                {renovation ? '施工负责人' : '执行人'}：{order.assignee}
              </div>
            )}
            <div>登记时间：{formatDateTime(order.createdAt)}</div>
            {!renovation && order.status === 'COMPLETED' && (
              <div>
                完工费用：{formatMoney(order.cost)}
                {order.cost > 0 &&
                  ` · ${order.costBearer === 'TENANT' ? '租客' : '经营方'}承担`}
              </div>
            )}
          </div>
          {needsForm && (
            <Form
              form={form}
              initialValues={{ cost: '0', costBearer: ['LANDLORD'] }}
              onFinish={({ assignee, cost, costBearer }: Values) => {
                if (pending) return;
                onAction(action, {
                  assignee,
                  completion: {
                    cost: Number(cost ?? 0),
                    costBearer: Number(cost) > 0 ? costBearer?.[0] : undefined,
                  },
                });
              }}
              footer={
                <Button
                  type="submit"
                  color="primary"
                  block
                  loading={pending}
                  disabled={pending}
                >
                  {workOrderActions[action]}
                </Button>
              }
            >
              {action === 'assign' ? (
                <Form.Item
                  name="assignee"
                  label="执行人"
                  rules={[{ required: true, whitespace: true }]}
                >
                  <Input maxLength={100} placeholder="填写执行人" />
                </Form.Item>
              ) : (
                <>
                  <Form.Item
                    name="cost"
                    label="完工费用（元）"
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
                  {Number(inputCost) > 0 && (
                    <Form.Item
                      name="costBearer"
                      label="费用承担方"
                      rules={[{ required: true }]}
                    >
                      <Selector
                        options={[
                          { label: '我来承担（记支出）', value: 'LANDLORD' },
                          { label: '租客承担（记应收）', value: 'TENANT' },
                        ]}
                      />
                    </Form.Item>
                  )}
                </>
              )}
            </Form>
          )}
          {action && !needsForm && (
            <Button
              color="primary"
              block
              disabled={pending}
              loading={pending}
              onClick={() => void confirm(action)}
            >
              {workOrderActions[action]}
            </Button>
          )}
          {action && (
            <Button
              color="danger"
              fill="none"
              block
              disabled={pending}
              onClick={() => void confirm('cancel')}
            >
              取消工单
            </Button>
          )}
        </div>
      </div>
    </Popup>
  );
}
