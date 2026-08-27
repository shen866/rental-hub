import { useState } from 'react';
import {
  App,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useLeasesControllerCreate,
  useLeasesControllerList,
  useRoomsControllerList,
  useTenantsControllerCreate,
  useTenantsControllerList,
  type CreateLeaseDto,
  type LeaseDetailResponseDto,
  type LeaseListItemResponseDto,
  type LeasesControllerListParams,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { formatAmount, formatDate } from '../../lib/format';
import {
  enumLabel,
  enumOptions,
  enumTag,
  FEE_TYPE,
  LEASE_STATUS,
  RENT_CYCLE,
} from '../../constants/enums';

interface CreateLeaseForm {
  roomId: string;
  tenantId: string;
  startDate: Dayjs;
  endDate: Dayjs;
  rentCycle: string;
  rentAmount: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  roomDepositAmount?: number;
  keyDepositAmount?: number;
  initialWaterReading?: number;
  initialPowerReading?: number;
  status: 'DRAFT' | 'ACTIVE';
  fees?: { type: string; name: string; amount: number }[];
}

interface NewTenantForm {
  name: string;
  phone: string;
  idNumber?: string;
}

export default function LeaseListPage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();

  const [status, setStatus] = useState<string>();
  const [roomId, setRoomId] = useState<string>();
  const [createOpen, setCreateOpen] = useState(false);
  const [newTenantOpen, setNewTenantOpen] = useState(false);

  const [form] = Form.useForm<CreateLeaseForm>();
  const [tenantForm] = Form.useForm<NewTenantForm>();
  // 押金默认 2 倍房租（后端兜底），表单内实时提示
  const watchedRentAmount = Form.useWatch('rentAmount', form);

  const params: LeasesControllerListParams = {
    ...(status
      ? { status: status as LeasesControllerListParams['status'] }
      : {}),
    ...(roomId ? { roomId } : {}),
  };
  const { data, isLoading, refetch } = useLeasesControllerList(params);
  const leases = data?.data ?? [];

  const roomsQuery = useRoomsControllerList();
  const rooms = roomsQuery.data?.data ?? [];

  const tenantsQuery = useTenantsControllerList();
  const tenants = tenantsQuery.data?.data ?? [];

  const createMutation = useLeasesControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        const lease = resp.data as LeaseDetailResponseDto & {
          warning?: string;
        };
        message.success('签约成功');
        setCreateOpen(false);
        void refetch();
        const goDetail = () => {
          void navigate(`/leases/${lease.id}`);
        };
        if (lease.warning) {
          modal.warning({
            title: '租金覆盖度提醒',
            content: lease.warning,
            onOk: goDetail,
            afterClose: goDetail,
          });
        } else {
          goDetail();
        }
      },
      onError: showError,
    },
  });

  const createTenantMutation = useTenantsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        message.success('租客创建成功');
        setNewTenantOpen(false);
        tenantForm.resetFields();
        void tenantsQuery.refetch().then(() => {
          if (resp.status === 201) {
            form.setFieldValue('tenantId', resp.data.id);
          }
        });
      },
      onError: showError,
    },
  });

  const onCreate = (values: CreateLeaseForm) => {
    const dto: CreateLeaseDto = {
      roomId: values.roomId,
      tenantId: values.tenantId,
      startDate: values.startDate.format('YYYY-MM-DD'),
      endDate: values.endDate.format('YYYY-MM-DD'),
      rentCycle: values.rentCycle as CreateLeaseDto['rentCycle'],
      rentAmount: values.rentAmount,
      waterUnitPrice: values.waterUnitPrice,
      powerUnitPrice: values.powerUnitPrice,
      status: values.status,
      ...(values.roomDepositAmount !== undefined &&
      values.roomDepositAmount !== null
        ? { roomDepositAmount: values.roomDepositAmount }
        : {}),
      ...(values.keyDepositAmount !== undefined &&
      values.keyDepositAmount !== null
        ? { keyDepositAmount: values.keyDepositAmount }
        : {}),
      ...(values.initialWaterReading !== undefined &&
      values.initialWaterReading !== null
        ? { initialWaterReading: values.initialWaterReading }
        : {}),
      ...(values.initialPowerReading !== undefined &&
      values.initialPowerReading !== null
        ? { initialPowerReading: values.initialPowerReading }
        : {}),
      ...(values.fees && values.fees.length > 0
        ? {
            fees: values.fees.map((f) => ({
              type: f.type as NonNullable<
                CreateLeaseDto['fees']
              >[number]['type'],
              name: f.name,
              amount: f.amount,
            })),
          }
        : {}),
    };
    createMutation.mutate({ data: dto });
  };

  const vacantRooms = rooms.filter((r) => r.status === 'VACANT');

  return (
    <Card
      title="租约管理"
      extra={
        <Button type="primary" onClick={() => setCreateOpen(true)}>
          签约
        </Button>
      }
    >
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          allowClear
          placeholder="状态筛选"
          style={{ width: 160 }}
          options={enumOptions(LEASE_STATUS)}
          value={status}
          onChange={(v) => setStatus(v)}
        />
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="房间筛选"
          style={{ width: 220 }}
          options={rooms.map((r) => ({
            label: `${r.apartment?.name ?? ''}-${r.roomNo}`,
            value: r.id,
          }))}
          value={roomId}
          onChange={(v) => setRoomId(v)}
        />
      </Space>

      <Table<LeaseListItemResponseDto>
        rowKey="id"
        loading={isLoading}
        dataSource={leases}
        pagination={{ pageSize: 20 }}
        columns={[
          {
            title: '房间',
            key: 'room',
            render: (_, record) =>
              `${record.room?.apartment?.name ?? ''}-${record.room?.roomNo ?? ''}`,
          },
          {
            title: '租客',
            key: 'tenant',
            render: (_, record) => (
              <span>
                {record.tenant?.name}
                <span style={{ color: '#999', marginLeft: 8 }}>
                  {record.tenant?.phone}
                </span>
              </span>
            ),
          },
          {
            title: '起止日期',
            key: 'period',
            render: (_, record) =>
              `${formatDate(record.startDate)} ~ ${formatDate(record.endDate)}`,
          },
          {
            title: '账期',
            dataIndex: 'rentCycle',
            render: (v: string) => enumLabel(RENT_CYCLE, v),
          },
          {
            title: '租金',
            dataIndex: 'rentAmount',
            align: 'right',
            render: (v: number) => formatAmount(v),
          },
          {
            title: '状态',
            key: 'status',
            render: (_, record) => (
              <Space size={4}>
                {enumTag(LEASE_STATUS, record.status)}
                {record.hasExpired && <Tag color="red">已过期</Tag>}
              </Space>
            ),
          },
          {
            title: '操作',
            key: 'actions',
            render: (_, record) => (
              <Link to={`/leases/${record.id}`}>详情</Link>
            ),
          },
        ]}
      />

      <Modal
        title="签约（创建租约）"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
        destroyOnHidden
        width={720}
      >
        <Form<CreateLeaseForm>
          form={form}
          layout="vertical"
          onFinish={onCreate}
          initialValues={{ status: 'DRAFT', rentCycle: 'MONTHLY' }}
        >
          <Form.Item
            name="roomId"
            label="房间"
            rules={[{ required: true, message: '请选择房间' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="仅空置房间可签约"
              options={vacantRooms.map((r) => ({
                label: `${r.apartment?.name ?? ''}-${r.roomNo}`,
                value: r.id,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="tenantId"
            label="租客"
            rules={[{ required: true, message: '请选择租客' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="选择租客"
              options={tenants.map((t) => ({
                label: `${t.name}（${t.phone}）`,
                value: t.id,
              }))}
            />
          </Form.Item>
          {!newTenantOpen && (
            <Button
              type="link"
              style={{ padding: 0, marginBottom: 16 }}
              onClick={() => setNewTenantOpen(true)}
            >
              没有该租客？点击新建租客
            </Button>
          )}
          {newTenantOpen && (
            <Card size="small" title="新建租客" style={{ marginBottom: 16 }}>
              <Form<NewTenantForm>
                form={tenantForm}
                layout="inline"
                onFinish={(values) =>
                  createTenantMutation.mutate({ data: values })
                }
              >
                <Form.Item
                  name="name"
                  rules={[{ required: true, message: '姓名' }]}
                >
                  <Input placeholder="姓名" style={{ width: 120 }} />
                </Form.Item>
                <Form.Item
                  name="phone"
                  rules={[
                    { required: true, message: '手机号' },
                    { pattern: /^1\d{10}$/, message: '手机号格式不正确' },
                  ]}
                >
                  <Input placeholder="手机号" style={{ width: 160 }} />
                </Form.Item>
                <Form.Item name="idNumber">
                  <Input
                    placeholder="身份证号（可选）"
                    style={{ width: 180 }}
                  />
                </Form.Item>
                <Form.Item>
                  <Space>
                    <Button
                      type="primary"
                      htmlType="submit"
                      size="small"
                      loading={createTenantMutation.isPending}
                    >
                      创建并选中
                    </Button>
                    <Button
                      size="small"
                      onClick={() => setNewTenantOpen(false)}
                    >
                      取消
                    </Button>
                  </Space>
                </Form.Item>
              </Form>
            </Card>
          )}
          <Space size={16} wrap>
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[{ required: true, message: '请选择起租日期' }]}
            >
              <DatePicker />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="结束日期"
              rules={[{ required: true, message: '请选择结束日期' }]}
            >
              <DatePicker
                disabledDate={(d) => {
                  const start = form.getFieldValue('startDate') as
                    Dayjs | undefined;
                  return start ? d.isBefore(dayjs(start)) : false;
                }}
              />
            </Form.Item>
            <Form.Item
              name="rentCycle"
              label="付款周期"
              rules={[{ required: true }]}
            >
              <Select
                style={{ width: 120 }}
                options={enumOptions(RENT_CYCLE)}
              />
            </Form.Item>
          </Space>
          <Space size={16} wrap>
            <Form.Item
              name="rentAmount"
              label="每期租金（元）"
              rules={[{ required: true, message: '请输入租金' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item
              name="waterUnitPrice"
              label="水费单价（元/吨）"
              rules={[{ required: true, message: '请输入水费单价' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 140 }} />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价（元/度）"
              rules={[{ required: true, message: '请输入电费单价' }]}
            >
              <InputNumber min={1} precision={2} style={{ width: 140 }} />
            </Form.Item>
          </Space>
          <Space size={16} wrap>
            <Form.Item
              name="roomDepositAmount"
              label="房租押金（元，可选）"
              extra="缺省为 2 倍房租"
            >
              <InputNumber
                min={0}
                precision={2}
                style={{ width: 160 }}
                placeholder={
                  watchedRentAmount
                    ? String(Math.round(watchedRentAmount * 2 * 100) / 100)
                    : undefined
                }
              />
            </Form.Item>
            <Form.Item name="keyDepositAmount" label="钥匙押金（元，可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="initialWaterReading" label="初始水表读数（可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="initialPowerReading" label="初始电表读数（可选）">
              <InputNumber min={0} precision={2} style={{ width: 160 }} />
            </Form.Item>
          </Space>
          <Form.Item
            name="status"
            label="初始状态"
            rules={[{ required: true }]}
          >
            <Radio.Group
              options={[
                { label: '草稿（不占用房间）', value: 'DRAFT' },
                { label: '立即生效（占用房间）', value: 'ACTIVE' },
              ]}
            />
          </Form.Item>
          <Form.List name="fees">
            {(fields, { add, remove }) => (
              <>
                {fields.map((field) => (
                  <Space
                    key={field.key}
                    align="baseline"
                    wrap
                    style={{ display: 'flex', marginBottom: 8 }}
                  >
                    <Form.Item
                      name={[field.name, 'type']}
                      label={field.name === 0 ? '附加费类型' : ''}
                      rules={[{ required: true, message: '类型' }]}
                    >
                      <Select
                        style={{ width: 130 }}
                        options={enumOptions(FEE_TYPE)}
                        placeholder="类型"
                      />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'name']}
                      label={field.name === 0 ? '名称' : ''}
                      rules={[{ required: true, message: '名称' }]}
                    >
                      <Input placeholder="如：管理费" style={{ width: 160 }} />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'amount']}
                      label={field.name === 0 ? '每期金额' : ''}
                      rules={[{ required: true, message: '金额' }]}
                    >
                      <InputNumber
                        min={1}
                        precision={2}
                        style={{ width: 130 }}
                      />
                    </Form.Item>
                    <MinusCircleOutlined onClick={() => remove(field.name)} />
                  </Space>
                ))}
                <Form.Item>
                  <Button
                    type="dashed"
                    onClick={() => add()}
                    icon={<PlusOutlined />}
                  >
                    添加附加费
                  </Button>
                </Form.Item>
              </>
            )}
          </Form.List>
        </Form>
      </Modal>
    </Card>
  );
}
