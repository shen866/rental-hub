import { PlusOutlined } from '@ant-design/icons';
import { useState } from 'react';
import {
  App,
  Button,
  DatePicker,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
} from 'antd';
import { Link, useNavigate } from 'react-router-dom';
import type { Dayjs } from 'dayjs';
import {
  useApartmentsControllerCreate,
  useApartmentsControllerListOptions,
  useLandlordsControllerCreate,
  useLandlordsControllerList,
  useMasterLeasesControllerList,
  useMasterLeasesControllerSign,
} from '@rental-hub/api-client';
import type {
  EscalationStepDto,
  MasterLease,
  MasterLeasesControllerListStatus,
  SignMasterLeaseDtoRentCycle,
  SignMasterLeaseDtoStatus,
  SignMasterLeaseDtoUtilityBillingMode,
} from '@rental-hub/api-client';
import {
  enumLabel,
  enumOptions,
  LEASE_STATUS,
  RENT_CYCLE,
  UTILITY_BILLING_MODE,
} from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  EmptyState,
  EnumStatusTag,
  MoneyText,
  PageCard,
  PageHeader,
  ResizableTable,
} from '../../components';
import type { ResizableColumnType } from '../../components';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { EscalationFields } from './EscalationFields';

interface SignFormValues {
  apartmentId: string;
  landlordId: string;
  startDate: { format: (pattern: string) => string };
  endDate: { format: (pattern: string) => string };
  rentCycle: SignMasterLeaseDtoRentCycle;
  rentAmount: number;
  depositAmount?: number;
  utilityBillingMode: SignMasterLeaseDtoUtilityBillingMode;
  /** METERED 时必填，LANDLORD_BILL 不提交 */
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  freeRentDays?: number;
  /** 免租月数（换算辅助：自动推算起收租日期） */
  freeRentMonths?: number;
  /** 起收租日期（计费口径：其前不产生应付） */
  rentStartDate?: { format: (pattern: string) => string };
  escalations?: EscalationStepDto[];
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

interface NewApartmentForm {
  name: string;
  address: string;
  floors?: number;
}

export default function MasterLeaseListPage() {
  const tableSticky = useStickyTable();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();

  const [status, setStatus] = useState<string>();
  const [apartmentId, setApartmentId] = useState<string>();
  const [landlordId, setLandlordId] = useState<string>();
  const { page, pageSize, setPage, pagination } = usePagination();
  const [signOpen, setSignOpen] = useState(false);
  const [newLandlordOpen, setNewLandlordOpen] = useState(false);
  const [newApartmentOpen, setNewApartmentOpen] = useState(false);
  const [form] = Form.useForm<SignFormValues>();
  const [landlordForm] = Form.useForm<NewLandlordForm>();
  const [apartmentForm] = Form.useForm<NewApartmentForm>();

  const params = {
    ...(status ? { status: status as MasterLeasesControllerListStatus } : {}),
    ...(apartmentId ? { apartmentId } : {}),
    ...(landlordId ? { landlordId } : {}),
    page,
    pageSize,
  };
  const { data, isLoading, refetch } = useMasterLeasesControllerList(params);
  const total = data?.data?.total ?? 0;
  const apartmentsQuery = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const landlordsQuery = useLandlordsControllerList({ pageSize: 1000 });

  const signMutation = useMasterLeasesControllerSign({
    mutation: {
      onSuccess: (res) => {
        message.success('签约成功');
        setSignOpen(false);
        setNewLandlordOpen(false);
        landlordForm.resetFields();
        setNewApartmentOpen(false);
        apartmentForm.resetFields();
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

  const createApartmentMutation = useApartmentsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        message.success('公寓创建成功');
        setNewApartmentOpen(false);
        apartmentForm.resetFields();
        void apartmentsQuery.refetch().then(() => {
          if (resp.status === 201) {
            form.setFieldValue('apartmentId', resp.data.id);
          }
        });
      },
      onError: showError,
    },
  });

  const apartmentOptions = (apartmentsQuery.data?.data?.items ?? []).map(
    (a) => ({
      label: a.name,
      value: a.id,
    }),
  );
  const landlordOptions = (landlordsQuery.data?.data?.items ?? []).map((l) => ({
    label: l.name,
    value: l.id,
  }));

  const columns: ResizableColumnType<MasterLease>[] = [
    {
      title: '公寓',
      dataIndex: ['apartment', 'name'],
      key: 'apartment',
      width: 150,
      minWidth: 120,
    },
    {
      title: '房东',
      dataIndex: ['landlord', 'name'],
      key: 'landlord',
      width: 110,
      minWidth: 90,
    },
    {
      title: '起止日期',
      key: 'period',
      width: 210,
      minWidth: 180,
      render: (_, r) => `${formatDate(r.startDate)} ~ ${formatDate(r.endDate)}`,
    },
    {
      title: '账期',
      dataIndex: 'rentCycle',
      key: 'rentCycle',
      width: 100,
      minWidth: 100,
      render: (v: string) => enumLabel(RENT_CYCLE, v),
    },
    {
      title: '租金',
      dataIndex: 'rentAmount',
      key: 'rentAmount',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (v: number) => <MoneyText value={v} />,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      minWidth: 80,
      render: (v: string) => <EnumStatusTag map={LEASE_STATUS} value={v} />,
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      minWidth: 90,
      fixed: 'right',
      render: (_, r) => <Link to={`/master-leases/${r.id}`}>详情</Link>,
    },
  ];

  const onCreateLandlord = async () => {
    const values = await landlordForm.validateFields();
    createLandlordMutation.mutate({ data: values });
  };

  const onCreateApartment = async () => {
    const values = await apartmentForm.validateFields();
    createApartmentMutation.mutate({ data: values });
  };

  /** 打开签约弹窗（重置内嵌的新房东/新公寓子表单） */
  const openSignModal = () => {
    setSignOpen(true);
    setNewLandlordOpen(false);
    landlordForm.resetFields();
    setNewApartmentOpen(false);
    apartmentForm.resetFields();
  };

  const onSign = async () => {
    const values = await form.validateFields();
    // 房东直缴无需单价，提交时不带单价字段
    const isMetered = values.utilityBillingMode === 'METERED';
    signMutation.mutate({
      data: {
        apartmentId: values.apartmentId,
        landlordId: values.landlordId,
        startDate: values.startDate.format('YYYY-MM-DD'),
        endDate: values.endDate.format('YYYY-MM-DD'),
        rentCycle: values.rentCycle,
        rentAmount: values.rentAmount,
        depositAmount: values.depositAmount,
        utilityBillingMode: values.utilityBillingMode,
        ...(isMetered
          ? {
              waterUnitPrice: values.waterUnitPrice,
              powerUnitPrice: values.powerUnitPrice,
            }
          : {}),
        freeRentDays: values.freeRentDays,
        ...(values.rentStartDate
          ? { rentStartDate: values.rentStartDate.format('YYYY-MM-DD') }
          : {}),
        escalations: values.escalations,
        status: values.status,
      },
    });
  };

  return (
    <>
      <PageHeader
        title="拿房合同"
        sub="与房东的整租合同，支持免租期、租金递增与两种水电结算方式。"
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openSignModal}
          >
            签约
          </Button>
        }
      />
      <PageCard>
        <Space style={{ marginBottom: 16 }} wrap>
          <Select
            placeholder="请选择状态"
            allowClear
            style={{ width: 140 }}
            options={enumOptions(LEASE_STATUS)}
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
          />
          <Select
            placeholder="请选择公寓"
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: 200 }}
            options={apartmentOptions}
            value={apartmentId}
            onChange={(value) => {
              setApartmentId(value);
              setPage(1);
            }}
          />
          <Select
            placeholder="请选择房东"
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: 180 }}
            options={landlordOptions}
            value={landlordId}
            onChange={(value) => {
              setLandlordId(value);
              setPage(1);
            }}
          />
        </Space>

        <ResizableTable
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={data?.data?.items ?? []}
          sticky={tableSticky}
          scroll={{ x: 'max-content' }}
          locale={{
            emptyText:
              status || apartmentId || landlordId ? (
                <EmptyState text="没有符合条件的拿房合同" />
              ) : (
                <EmptyState
                  icon="📄"
                  text="还没有拿房合同；如果是自有房产，可直接到「公寓房间」创建公寓"
                  action={
                    <Button type="primary" onClick={openSignModal}>
                      去签约
                    </Button>
                  }
                />
              ),
          }}
          pagination={{ ...pagination, total }}
        />
      </PageCard>

      <Modal
        title="签约拿房合同"
        open={signOpen}
        onOk={() => void onSign()}
        confirmLoading={signMutation.isPending}
        onCancel={() => {
          setSignOpen(false);
          setNewLandlordOpen(false);
          landlordForm.resetFields();
          setNewApartmentOpen(false);
          apartmentForm.resetFields();
        }}
        destroyOnHidden
        width={640}
      >
        <Form
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{
            status: 'DRAFT',
            utilityBillingMode: 'LANDLORD_BILL',
          }}
        >
          <Form.Item label="公寓" required>
            <Flex gap={8}>
              <Form.Item
                name="apartmentId"
                rules={[{ required: true, message: '请选择公寓' }]}
                noStyle
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={apartmentOptions}
                  placeholder="请选择公寓"
                />
              </Form.Item>
              <Button
                type="dashed"
                icon={<PlusOutlined />}
                onClick={() => setNewApartmentOpen(true)}
              >
                创建公寓
              </Button>
            </Flex>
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
              <Button
                type="dashed"
                icon={<PlusOutlined />}
                onClick={() => setNewLandlordOpen(true)}
              >
                添加新房东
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
          <Form.Item
            name="utilityBillingMode"
            label="水电结算方式"
            rules={[{ required: true, message: '请选择水电结算方式' }]}
          >
            <Select options={enumOptions(UTILITY_BILLING_MODE)} />
          </Form.Item>
          {/* 单价仅抄表结算时需要 */}
          <Form.Item noStyle shouldUpdate>
            {({ getFieldValue }) =>
              getFieldValue('utilityBillingMode') === 'METERED' && (
                <Space.Compact block>
                  <Form.Item
                    name="waterUnitPrice"
                    label="水费单价"
                    style={{ width: '50%' }}
                    rules={[{ required: true, message: '请输入水费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                  <Form.Item
                    name="powerUnitPrice"
                    label="电费单价"
                    style={{ width: '50%' }}
                    rules={[{ required: true, message: '请输入电费单价' }]}
                  >
                    <InputNumber
                      min={0}
                      precision={2}
                      style={{ width: '100%' }}
                    />
                  </Form.Item>
                </Space.Compact>
              )
            }
          </Form.Item>
          <Form.Item
            name="freeRentDays"
            label="免租天数（仅记录展示，不参与计费）"
          >
            <InputNumber min={0} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Space.Compact block>
            <Form.Item
              name="freeRentMonths"
              label="免租月数（换算辅助）"
              style={{ width: '50%' }}
              extra="按 开始日期 + 免租月数 自动推算起收租日期"
            >
              <InputNumber
                min={0}
                precision={0}
                style={{ width: '100%' }}
                onChange={(value) => {
                  // 交接日期 + 免租月数 → 起收租日期；可手动微调
                  const start = form.getFieldValue('startDate') as
                    Dayjs | undefined;
                  if (!start || value === null || value === undefined) {
                    return;
                  }
                  form.setFieldValue(
                    'rentStartDate',
                    start.add(value, 'month'),
                  );
                }}
              />
            </Form.Item>
            <Form.Item
              name="rentStartDate"
              label="起收租日期（计费起点）"
              style={{ width: '50%' }}
              extra="该日期前不产生应付，缺省为开始日期"
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Space.Compact>
          <EscalationFields />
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
            <Input placeholder="请输入房东姓名或公司名" />
          </Form.Item>
          <Form.Item
            name="phone"
            label="电话"
            rules={[
              { required: true, message: '请输入电话' },
              { pattern: /^1\d{10}$/, message: '请输入 11 位手机号' },
            ]}
          >
            <Input placeholder="请输入手机号" maxLength={11} />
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

      <Modal
        title="创建公寓"
        open={newApartmentOpen}
        onOk={() => void onCreateApartment()}
        confirmLoading={createApartmentMutation.isPending}
        onCancel={() => {
          setNewApartmentOpen(false);
          apartmentForm.resetFields();
        }}
        destroyOnHidden
        width={480}
      >
        <Form<NewApartmentForm>
          form={apartmentForm}
          layout="vertical"
          preserve={false}
        >
          <Form.Item
            name="name"
            label="公寓名称"
            rules={[{ required: true, message: '请输入公寓名称' }]}
          >
            <Input placeholder="请输入公寓名称" />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[{ required: true, message: '请输入地址' }]}
          >
            <Input placeholder="请输入公寓地址" />
          </Form.Item>
          <Form.Item name="floors" label="楼层数">
            <InputNumber
              min={1}
              precision={0}
              style={{ width: '100%' }}
              placeholder="选填"
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
