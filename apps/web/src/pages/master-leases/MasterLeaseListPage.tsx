import { useState } from 'react';
import {
  App,
  Button,
  Card,
  DatePicker,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Table,
} from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import type { ColumnsType } from 'antd/es/table';
import {
  useApartmentsControllerList,
  useLandlordsControllerCreate,
  useLandlordsControllerList,
  useMasterLeasesControllerList,
  useMasterLeasesControllerSign,
} from '@rental-hub/api-client';
import type {
  MasterLease,
  MasterLeasesControllerListStatus,
  SignMasterLeaseDtoRentCycle,
  SignMasterLeaseDtoStatus,
} from '@rental-hub/api-client';
import {
  enumLabel,
  enumOptions,
  enumTag,
  LEASE_STATUS,
  RENT_CYCLE,
} from '../../constants/enums';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface SignFormValues {
  apartmentId: string;
  landlordId: string;
  startDate: { format: (pattern: string) => string };
  endDate: { format: (pattern: string) => string };
  rentCycle: SignMasterLeaseDtoRentCycle;
  rentAmount: number;
  depositAmount?: number;
  waterUnitPrice: number;
  powerUnitPrice: number;
  freeRentDays?: number;
  escalationRate?: number;
  escalationStartCycle?: number;
  status: SignMasterLeaseDtoStatus;
}

interface NewLandlordForm {
  name: string;
  phone: string;
  idNumber?: string;
  bankName?: string;
  bankAccount?: string;
  note?: string;
}

export default function MasterLeaseListPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();

  const [status, setStatus] = useState<string>();
  const [apartmentId, setApartmentId] = useState<string>();
  const [landlordId, setLandlordId] = useState<string>();
  const [signOpen, setSignOpen] = useState(false);
  const [newLandlordOpen, setNewLandlordOpen] = useState(false);
  const [form] = Form.useForm<SignFormValues>();
  const [landlordForm] = Form.useForm<NewLandlordForm>();

  const params = {
    ...(status ? { status: status as MasterLeasesControllerListStatus } : {}),
    ...(apartmentId ? { apartmentId } : {}),
    ...(landlordId ? { landlordId } : {}),
  };
  const { data, isLoading, refetch } = useMasterLeasesControllerList(params);
  const apartmentsQuery = useApartmentsControllerList();
  const landlordsQuery = useLandlordsControllerList();

  const signMutation = useMasterLeasesControllerSign({
    mutation: {
      onSuccess: (res) => {
        message.success('签约成功');
        setSignOpen(false);
        setNewLandlordOpen(false);
        landlordForm.resetFields();
        const id = (res.data as MasterLease | undefined)?.id;
        if (id) {
          void navigate(`/master-leases/${id}`);
        } else {
          void refetch();
        }
      },
      onError: showError,
    },
  });

  const createLandlordMutation = useLandlordsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        message.success('房东创建成功');
        setNewLandlordOpen(false);
        landlordForm.resetFields();
        void landlordsQuery.refetch().then(() => {
          if (resp.status === 201) {
            form.setFieldValue('landlordId', resp.data.id);
          }
        });
      },
      onError: showError,
    },
  });

  const apartmentOptions = (apartmentsQuery.data?.data ?? []).map((a) => ({
    label: a.name,
    value: a.id,
  }));
  const landlordOptions = (landlordsQuery.data?.data ?? []).map((l) => ({
    label: l.name,
    value: l.id,
  }));

  const columns: ColumnsType<MasterLease> = [
    { title: '公寓', dataIndex: ['apartment', 'name'], key: 'apartment' },
    { title: '房东', dataIndex: ['landlord', 'name'], key: 'landlord' },
    {
      title: '起止日期',
      key: 'period',
      render: (_, r) => `${formatDate(r.startDate)} ~ ${formatDate(r.endDate)}`,
    },
    {
      title: '账期',
      dataIndex: 'rentCycle',
      key: 'rentCycle',
      render: (v: string) => enumLabel(RENT_CYCLE, v),
    },
    {
      title: '租金',
      dataIndex: 'rentAmount',
      key: 'rentAmount',
      align: 'right',
      render: (v: number) => formatAmount(v),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (v: string) => enumTag(LEASE_STATUS, v),
    },
    {
      title: '操作',
      key: 'action',
      render: (_, r) => <Link to={`/master-leases/${r.id}`}>详情</Link>,
    },
  ];

  const onCreateLandlord = async () => {
    const values = await landlordForm.validateFields();
    createLandlordMutation.mutate({ data: values });
  };

  const onSign = async () => {
    const values = await form.validateFields();
    signMutation.mutate({
      data: {
        apartmentId: values.apartmentId,
        landlordId: values.landlordId,
        startDate: values.startDate.format('YYYY-MM-DD'),
        endDate: values.endDate.format('YYYY-MM-DD'),
        rentCycle: values.rentCycle,
        rentAmount: values.rentAmount,
        depositAmount: values.depositAmount,
        waterUnitPrice: values.waterUnitPrice,
        powerUnitPrice: values.powerUnitPrice,
        freeRentDays: values.freeRentDays,
        escalationRate: values.escalationRate,
        escalationStartCycle: values.escalationStartCycle,
        status: values.status,
      },
    });
  };

  return (
    <Card
      title="拿房合同"
      extra={
        <Button
          type="primary"
          onClick={() => {
            setSignOpen(true);
            setNewLandlordOpen(false);
            landlordForm.resetFields();
          }}
        >
          签约
        </Button>
      }
    >
      <Space style={{ marginBottom: 16 }} wrap>
        <Select
          placeholder="状态"
          allowClear
          style={{ width: 140 }}
          options={enumOptions(LEASE_STATUS)}
          value={status}
          onChange={setStatus}
        />
        <Select
          placeholder="公寓"
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: 200 }}
          options={apartmentOptions}
          value={apartmentId}
          onChange={setApartmentId}
        />
        <Select
          placeholder="房东"
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: 180 }}
          options={landlordOptions}
          value={landlordId}
          onChange={setLandlordId}
        />
      </Space>

      <Table
        rowKey="id"
        loading={isLoading}
        columns={columns}
        dataSource={data?.data ?? []}
        pagination={{ pageSize: 20 }}
      />

      <Modal
        title="签约拿房合同"
        open={signOpen}
        onOk={() => void onSign()}
        confirmLoading={signMutation.isPending}
        onCancel={() => {
          setSignOpen(false);
          setNewLandlordOpen(false);
          landlordForm.resetFields();
        }}
        destroyOnHidden
        width={640}
      >
        <Form form={form} layout="vertical" initialValues={{ status: 'DRAFT' }}>
          <Form.Item
            name="apartmentId"
            label="公寓"
            rules={[{ required: true, message: '请选择公寓' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={apartmentOptions}
            />
          </Form.Item>
          <Form.Item label="房东" required>
            <Flex gap={8}>
              <Form.Item
                name="landlordId"
                rules={[{ required: true, message: '请选择房东' }]}
                noStyle
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={landlordOptions}
                  placeholder="请选择房东"
                />
              </Form.Item>
              <Button type="dashed" onClick={() => setNewLandlordOpen(true)}>
                ＋ 添加新房东
              </Button>
            </Flex>
          </Form.Item>
          <Space.Compact block>
            <Form.Item
              name="startDate"
              label="开始日期"
              style={{ width: '50%' }}
              rules={[{ required: true, message: '请选择开始日期' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="结束日期"
              style={{ width: '50%' }}
              rules={[{ required: true, message: '请选择结束日期' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Form.Item
            name="rentCycle"
            label="账期"
            rules={[{ required: true, message: '请选择账期' }]}
          >
            <Select options={enumOptions(RENT_CYCLE)} />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="整租租金"
            rules={[{ required: true, message: '请输入租金' }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="depositAmount" label="付房东押金（可选）">
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
          <Space.Compact block>
            <Form.Item
              name="waterUnitPrice"
              label="水费单价"
              style={{ width: '50%' }}
              rules={[{ required: true, message: '请输入水费单价' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价"
              style={{ width: '50%' }}
              rules={[{ required: true, message: '请输入电费单价' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="freeRentDays" label="免租天数（可选）">
            <InputNumber min={0} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Space.Compact block>
            <Form.Item
              name="escalationRate"
              label="每周期递增比例（可选，如 0.05）"
              style={{ width: '50%' }}
            >
              <InputNumber
                min={0}
                max={1}
                step={0.01}
                style={{ width: '100%' }}
              />
            </Form.Item>
            <Form.Item
              name="escalationStartCycle"
              label="递增起始周期（可选，1 起计）"
              style={{ width: '50%' }}
            >
              <InputNumber min={1} precision={0} style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <Form.Item name="status" label="初始状态">
            <Radio.Group
              options={[
                { label: '草稿', value: 'DRAFT' },
                { label: '直接生效', value: 'ACTIVE' },
              ]}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="添加新房东"
        open={newLandlordOpen}
        onOk={() => void onCreateLandlord()}
        confirmLoading={createLandlordMutation.isPending}
        onCancel={() => {
          setNewLandlordOpen(false);
          landlordForm.resetFields();
        }}
        destroyOnHidden
        width={480}
      >
        <Form<NewLandlordForm>
          form={landlordForm}
          layout="vertical"
          preserve={false}
        >
          <Form.Item
            name="name"
            label="姓名"
            rules={[{ required: true, message: '请输入姓名' }]}
          >
            <Input placeholder="房东姓名/公司名" />
          </Form.Item>
          <Form.Item
            name="phone"
            label="电话"
            rules={[
              { required: true, message: '请输入电话' },
              { pattern: /^1\d{10}$/, message: '请输入 11 位手机号' },
            ]}
          >
            <Input placeholder="11 位手机号" maxLength={11} />
          </Form.Item>
          <Form.Item name="idNumber" label="身份证号">
            <Input placeholder="选填" />
          </Form.Item>
          <Form.Item name="bankName" label="开户行">
            <Input placeholder="选填" />
          </Form.Item>
          <Form.Item name="bankAccount" label="银行账号">
            <Input placeholder="选填" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
