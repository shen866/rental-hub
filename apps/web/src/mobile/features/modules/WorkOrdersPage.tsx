import { Button, Form, Input, Selector, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useRoomsControllerListOptions,
  useWorkOrdersControllerAssign,
  useWorkOrdersControllerComplete,
  useWorkOrdersControllerCreate,
  useWorkOrdersControllerList,
  type WorkOrder,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { ListState, SectionTitle, Status } from '../../components/UI';
import { errorMessage, money } from '../../lib/format';
import { selectorValueProps } from '../../lib/validation';
import ModuleLayout from './ModuleLayout';

const statusText = {
  REPORTED: '待派单',
  ASSIGNED: '待完工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};
type Mode = 'create' | 'assign' | 'complete' | null;

/** 移动端现场维修保洁工单。 */
export default function WorkOrdersPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>(null);
  const [selected, setSelected] = useState<WorkOrder | null>(null);
  const [form] = Form.useForm();
  const query = useWorkOrdersControllerList();
  const roomsQuery = useRoomsControllerListOptions({ pageSize: 1000 });
  const rooms = roomsQuery.data?.data?.items ?? [];
  const saved = (text: string) => () => {
    Toast.show(text);
    setMode(null);
    setSelected(null);
    form.resetFields();
    void query.refetch();
  };
  const create = useWorkOrdersControllerCreate({
    mutation: {
      onSuccess: saved('工单已登记'),
      onError: (error) => Toast.show(errorMessage(error)),
    },
  });
  const assign = useWorkOrdersControllerAssign({
    mutation: {
      onSuccess: saved('派单成功'),
      onError: (error) => Toast.show(errorMessage(error)),
    },
  });
  const complete = useWorkOrdersControllerComplete({
    mutation: {
      onSuccess: saved('完工及费用已登记'),
      onError: (error) => Toast.show(errorMessage(error)),
    },
  });
  const open = (next: Mode, order?: WorkOrder) => {
    setMode(next);
    setSelected(order ?? null);
    if (next === 'assign') form.setFieldsValue({ assignee: order?.assignee });
  };
  const submit = (values: Record<string, string | number | undefined>) => {
    if (mode === 'create')
      create.mutate({
        data: {
          roomId: String(values.roomId),
          type: values.type as 'REPAIR' | 'CLEANING',
          description: String(values.description),
          ...(values.assignee ? { assignee: String(values.assignee) } : {}),
        },
      });
    if (mode === 'assign' && selected)
      assign.mutate({
        id: selected.id,
        data: { assignee: String(values.assignee) },
      });
    if (mode === 'complete' && selected)
      complete.mutate({
        id: selected.id,
        data: {
          cost: Number(values.cost ?? 0),
          costBearer: values.costBearer as 'LANDLORD' | 'TENANT',
        },
      });
  };
  return (
    <ModuleLayout>
      <div className="room-list-actions">
        <Button color="primary" onClick={() => open('create')}>
          登记工单
        </Button>
      </div>
      <ListState
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={!query.data?.data.length}
        emptyText="暂无工单"
      />
      <section>
        {(query.data?.data ?? []).map((order) => (
          <article className="fee-card" key={order.id}>
            <SectionTitle
              title={`${order.room.apartment?.name ?? ''} · ${order.room.roomNo}`}
            />
            <p>
              {order.type === 'REPAIR' ? '维修' : '保洁'} · {order.description}
            </p>
            <p>
              <Status>{statusText[order.status]}</Status> 执行人：
              {order.assignee || '待派单'}
            </p>
            <p>
              费用：{money(order.cost)} ·{' '}
              {order.costBearer === 'TENANT'
                ? '租客承担'
                : order.costBearer === 'LANDLORD'
                  ? '房东承担'
                  : '未确认'}
            </p>
            <div className="room-list-actions">
              {order.status === 'REPORTED' && (
                <Button size="small" onClick={() => open('assign', order)}>
                  派单
                </Button>
              )}
              {order.status === 'ASSIGNED' && (
                <Button
                  size="small"
                  color="primary"
                  onClick={() => open('complete', order)}
                >
                  完工
                </Button>
              )}
              {order.billId && (
                <Button
                  size="small"
                  fill="none"
                  onClick={() => void navigate(`/bills/${order.billId}`)}
                >
                  查看应收
                </Button>
              )}
              {order.expenseId && (
                <Button
                  size="small"
                  fill="none"
                  onClick={() =>
                    void navigate(`/expenses?expenseId=${order.expenseId}`)
                  }
                >
                  查看应付
                </Button>
              )}
            </div>
          </article>
        ))}
      </section>
      <FormSheet
        open={mode !== null}
        form={form}
        title={
          mode === 'create'
            ? '登记工单'
            : mode === 'assign'
              ? '工单派单'
              : '工单完工'
        }
        submitText="提交"
        loading={create.isPending || assign.isPending || complete.isPending}
        onClose={() => setMode(null)}
      >
        <Form form={form} layout="vertical" onFinish={submit}>
          {mode === 'create' && (
            <>
              <Form.Item
                name="roomId"
                label="房间"
                rules={[{ required: true }]}
                {...selectorValueProps}
              >
                <Selector
                  options={rooms.map((room) => ({
                    value: room.id,
                    label: `${room.apartmentName} · ${room.roomNo}`,
                  }))}
                />
              </Form.Item>
              <Form.Item
                name="type"
                label="类型"
                rules={[{ required: true }]}
                {...selectorValueProps}
              >
                <Selector
                  options={[
                    { value: 'REPAIR', label: '维修' },
                    { value: 'CLEANING', label: '保洁' },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="description"
                label="事项"
                rules={[{ required: true }]}
              >
                <Input maxLength={1000} />
              </Form.Item>
              <Form.Item name="assignee" label="执行人（可选）">
                <Input maxLength={100} />
              </Form.Item>
            </>
          )}
          {mode === 'assign' && (
            <Form.Item
              name="assignee"
              label="执行人"
              rules={[{ required: true }]}
            >
              <Input maxLength={100} />
            </Form.Item>
          )}
          {mode === 'complete' && (
            <>
              <Form.Item
                name="cost"
                label="完工费用"
                rules={[{ required: true }]}
              >
                <NumberInput ariaLabel="完工费用" min={0} />
              </Form.Item>
              <Form.Item
                name="costBearer"
                label="承担方"
                rules={[{ required: true }]}
                {...selectorValueProps}
              >
                <Selector
                  options={[
                    { value: 'LANDLORD', label: '房东承担（生成应付）' },
                    { value: 'TENANT', label: '租客承担（生成应收）' },
                  ]}
                />
              </Form.Item>
            </>
          )}
        </Form>
      </FormSheet>
    </ModuleLayout>
  );
}
