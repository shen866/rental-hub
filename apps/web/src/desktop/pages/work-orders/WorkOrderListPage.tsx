import RenovationsPanel from './RenovationsPanel';
import { useState } from 'react';
import {
  App,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Tag,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import {
  useRoomsControllerListOptions,
  useWorkOrdersControllerAssign,
  useWorkOrdersControllerCancel,
  useWorkOrdersControllerComplete,
  useWorkOrdersControllerCreate,
  useWorkOrdersControllerList,
  type WorkOrder,
} from '@rental-hub/api-client';
import { PageCard, PageHeader, ResizableTable } from '../../components';
import type { ResizableColumnType } from '../../components';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { formatAmount, formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

const statusLabels = {
  REPORTED: '待派单',
  ASSIGNED: '待完工',
  COMPLETED: '已完工',
  CANCELLED: '已取消',
};
const typeLabels = { REPAIR: '维修', CLEANING: '保洁' };

type EditorMode = 'create' | 'assign' | 'complete' | null;

/** 维修保洁工单及完工费用归属。 */
export default function WorkOrderListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [mode, setMode] = useState<EditorMode>(null);
  const [selected, setSelected] = useState<WorkOrder | null>(null);
  const [form] = Form.useForm();
  const query = useWorkOrdersControllerList();
  const roomsQuery = useRoomsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const rooms = roomsQuery.data?.data?.items ?? [];
  const refresh = (text: string) => () => {
    message.success(text);
    setMode(null);
    setSelected(null);
    form.resetFields();
    void query.refetch();
  };
  const create = useWorkOrdersControllerCreate({
    mutation: { onSuccess: refresh('工单已登记'), onError: showError },
  });
  const assign = useWorkOrdersControllerAssign({
    mutation: { onSuccess: refresh('派单成功'), onError: showError },
  });
  const complete = useWorkOrdersControllerComplete({
    mutation: {
      onSuccess: refresh('完工及费用归属已登记'),
      onError: showError,
    },
  });
  const cancel = useWorkOrdersControllerCancel({
    mutation: { onSuccess: refresh('工单已取消'), onError: showError },
  });
  const open = (nextMode: EditorMode, order?: WorkOrder) => {
    setSelected(order ?? null);
    setMode(nextMode);
    if (nextMode === 'assign')
      form.setFieldsValue({ assignee: order?.assignee });
    if (nextMode === 'complete')
      form.setFieldsValue({ cost: order?.cost ?? 0, costBearer: 'LANDLORD' });
  };
  const submit = (values: {
    roomId?: string;
    type?: 'REPAIR' | 'CLEANING';
    description?: string;
    assignee?: string;
    cost?: number;
    costBearer?: 'LANDLORD' | 'TENANT';
  }) => {
    if (mode === 'create')
      create.mutate({
        data: {
          roomId: values.roomId,
          type: values.type,
          description: values.description,
          ...(values.assignee ? { assignee: values.assignee } : {}),
        },
      });
    if (mode === 'assign' && selected)
      assign.mutate({ id: selected.id, data: { assignee: values.assignee } });
    if (mode === 'complete' && selected)
      complete.mutate({
        id: selected.id,
        data: { cost: values.cost ?? 0, costBearer: values.costBearer },
      });
  };
  const columns: ResizableColumnType<WorkOrder>[] = [
    {
      title: '房间',
      key: 'room',
      width: 190,
      render: (_, order) =>
        `${order.room.apartment?.name ?? ''} · ${order.room.roomNo}`,
    },
    {
      title: '类型',
      dataIndex: 'type',
      width: 80,
      render: (value: string) => typeLabels[value as keyof typeof typeLabels],
    },
    { title: '事项', dataIndex: 'description', width: 220, ellipsis: true },
    {
      title: '执行人',
      dataIndex: 'assignee',
      width: 110,
      render: (value: string | null) => value || '-',
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value: string) => (
        <Tag
          color={
            value === 'COMPLETED'
              ? 'green'
              : value === 'ASSIGNED'
                ? 'blue'
                : 'gold'
          }
        >
          {statusLabels[value as keyof typeof statusLabels]}
        </Tag>
      ),
    },
    {
      title: '费用',
      dataIndex: 'cost',
      width: 110,
      align: 'right',
      render: (value: number) => formatAmount(value),
    },
    {
      title: '承担方',
      dataIndex: 'costBearer',
      width: 100,
      render: (value: string | null) =>
        value === 'TENANT'
          ? '租客'
          : value === 'LANDLORD'
            ? '我（二房东）'
            : '-',
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      width: 155,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      width: 220,
      fixed: 'right',
      render: (_, order) => (
        <Space>
          {order.status === 'REPORTED' && (
            <Button type="link" onClick={() => open('assign', order)}>
              派单
            </Button>
          )}
          {order.status === 'ASSIGNED' && (
            <Button type="link" onClick={() => open('complete', order)}>
              完工
            </Button>
          )}
          {(order.status === 'REPORTED' || order.status === 'ASSIGNED') && (
            <Popconfirm
              title="确认取消该工单？"
              okText="确认取消"
              cancelText="返回"
              okButtonProps={{ danger: true, loading: cancel.isPending }}
              onConfirm={() => cancel.mutate({ id: order.id })}
            >
              <Button type="link" danger>
                取消
              </Button>
            </Popconfirm>
          )}
          {order.billId && (
            <Button type="link" href={`/bills/${order.billId}`}>
              应收
            </Button>
          )}
          {order.expenseId && (
            <Button type="link" href={`/expenses?expenseId=${order.expenseId}`}>
              应付
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <RenovationsPanel />
      <PageHeader
        title="维修保洁工单"
        sub="登记 → 派单 → 完工 → 费用归属；我承担记支出，租客承担记应收。"
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => open('create')}
          >
            登记工单
          </Button>
        }
      />
      <PageCard>
        <ResizableTable
          rowKey="id"
          loading={query.isLoading}
          columns={columns}
          dataSource={query.data?.data ?? []}
          scroll={{ x: 'max-content' }}
        />
      </PageCard>
      <Modal
        title={
          mode === 'create'
            ? '登记工单'
            : mode === 'assign'
              ? '工单派单'
              : '工单完工'
        }
        open={mode !== null}
        onCancel={() => setMode(null)}
        onOk={() => form.submit()}
        confirmLoading={
          create.isPending || assign.isPending || complete.isPending
        }
        destroyOnHidden
      >
        <Form form={form} layout="vertical" preserve={false} onFinish={submit}>
          {mode === 'create' && (
            <>
              <Form.Item
                name="roomId"
                label="房间"
                rules={[{ required: true, message: '请选择房间' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={rooms.map((room) => ({
                    value: room.id,
                    label: `${room.apartmentName} · ${room.roomNo}`,
                  }))}
                />
              </Form.Item>
              <Form.Item
                name="type"
                label="类型"
                rules={[{ required: true, message: '请选择类型' }]}
              >
                <Select
                  options={[
                    { value: 'REPAIR', label: '维修' },
                    { value: 'CLEANING', label: '保洁' },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="description"
                label="事项"
                rules={[{ required: true, message: '请输入维修保洁事项' }]}
              >
                <Input.TextArea rows={3} maxLength={1000} />
              </Form.Item>
              <Form.Item name="assignee" label="执行人（可选，填写后直接派单）">
                <Input maxLength={100} />
              </Form.Item>
            </>
          )}
          {mode === 'assign' && (
            <Form.Item
              name="assignee"
              label="执行人"
              rules={[{ required: true, message: '请输入执行人' }]}
            >
              <Input maxLength={100} />
            </Form.Item>
          )}
          {mode === 'complete' && (
            <>
              <Form.Item
                name="cost"
                label="完工费用（元）"
                rules={[{ required: true, message: '请输入费用' }]}
              >
                <InputNumber min={0} precision={2} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name="costBearer"
                label="费用承担方"
                rules={[{ required: true, message: '请选择承担方' }]}
              >
                <Select
                  options={[
                    { value: 'LANDLORD', label: '我来承担（记支出）' },
                    { value: 'TENANT', label: '租客承担（记应收）' },
                  ]}
                />
              </Form.Item>
            </>
          )}
        </Form>
      </Modal>
    </div>
  );
}
