import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Steps,
  Switch,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useApartmentsControllerList,
  useLeasesControllerCreate,
  useRoomsControllerListOptions,
  useTenantsControllerList,
  type CreateLeaseDto,
  type LeaseDetailResponseDto,
  type Tenant,
} from '@rental-hub/api-client';
import { enumOptions, RENT_CYCLE } from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { formatAmount } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { DetailHeader, PageCard } from '../../components';
import { TenantFormModal } from '../../components/TenantFormModal';
import RoomPicker from './RoomPicker';

interface CreateLeaseForm {
  roomId: string;
  tenantId: string;
  startDate: Dayjs;
  endDate: Dayjs;
  rentCycle: string;
  paymentDay: number;
  rentAmount: number;
  managementFee?: number;
  waterUnitPrice?: number;
  powerUnitPrice?: number;
  roomDepositAmount?: number;
  keyDepositAmount?: number;
  initialWaterReading?: number;
  initialPowerReading?: number;
  autoRenew?: boolean;
  note?: string;
}

const STEP_LABELS = ['选择房间', '选择租客', '租金与押金', '租期与计费'];

function roundAmount(value: number) {
  return Math.round(value * 100) / 100;
}

/** 新建待首款租约；计费字段由房源定价模式决定。 */
export default function CreateLeasePage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const [form] = Form.useForm<CreateLeaseForm>();
  const [newTenantOpen, setNewTenantOpen] = useState(false);
  const roomsQuery = useRoomsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const rooms = roomsQuery.data?.data?.items ?? [];
  const vacantRooms = rooms.filter((room) => room.status === 'VACANT');
  const apartmentsQuery = useApartmentsControllerList({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartments = apartmentsQuery.data?.data?.items ?? [];
  const tenantsQuery = useTenantsControllerList({ pageSize: 1000 });
  const tenants = tenantsQuery.data?.data?.items ?? [];
  const watchedRoomId = Form.useWatch('roomId', form);
  const watchedTenantId = Form.useWatch('tenantId', form);
  const watchedRentAmount = Form.useWatch('rentAmount', form);
  const watchedDeposit = Form.useWatch('roomDepositAmount', form);
  const watchedStartDate = Form.useWatch('startDate', form);
  const watchedEndDate = Form.useWatch('endDate', form);
  const selectedRoom = rooms.find((room) => room.id === watchedRoomId);
  const pricingMode = apartments.find(
    (apartment) => apartment.id === selectedRoom?.apartmentId,
  )?.pricingMode;
  const isManagementMode = pricingMode === 'MANAGEMENT_FEE';

  useEffect(() => {
    if (!watchedRoomId || form.getFieldValue('rentAmount')) return;
    const targetRent = selectedRoom?.targetRent;
    if (!targetRent || targetRent <= 0) return;
    form.setFieldsValue({
      rentAmount: targetRent,
      roomDepositAmount: roundAmount(targetRent * 2),
    });
  }, [watchedRoomId, selectedRoom, form]);

  const createMutation = useLeasesControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        const lease = resp.data as LeaseDetailResponseDto & {
          warning?: string;
        };
        message.success('待首款租约已创建');
        const goDetail = () => void navigate(`/leases/${lease.id}`);
        if (lease.warning) {
          modal.warning({
            title: '租金覆盖度提醒',
            content: lease.warning,
            onOk: goDetail,
            afterClose: goDetail,
          });
        } else goDetail();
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
      paymentDay: values.paymentDay,
      rentAmount: values.rentAmount,
      managementFee: isManagementMode ? (values.managementFee ?? 0) : 0,
      autoRenew: values.autoRenew ?? true,
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      ...(values.roomDepositAmount != null
        ? { roomDepositAmount: values.roomDepositAmount }
        : {}),
      ...(values.keyDepositAmount != null
        ? { keyDepositAmount: values.keyDepositAmount }
        : {}),
      ...(values.initialWaterReading != null
        ? { initialWaterReading: values.initialWaterReading }
        : {}),
      ...(values.initialPowerReading != null
        ? { initialPowerReading: values.initialPowerReading }
        : {}),
      ...(!isManagementMode && values.waterUnitPrice != null
        ? { waterUnitPrice: values.waterUnitPrice }
        : {}),
      ...(!isManagementMode && values.powerUnitPrice != null
        ? { powerUnitPrice: values.powerUnitPrice }
        : {}),
    };
    createMutation.mutate({ data: dto });
  };

  const expectedDeposit = watchedRentAmount
    ? roundAmount(watchedRentAmount * 2)
    : 0;
  const depositHint =
    watchedRentAmount != null && watchedRentAmount > 0
      ? watchedDeposit != null && watchedDeposit !== expectedDeposit
        ? `已手动修改（默认 ${formatAmount(expectedDeposit)}）`
        : `默认按两个月房租：${formatAmount(watchedRentAmount)} × 2`
      : null;
  const stepFlags = [
    Boolean(watchedRoomId),
    Boolean(watchedTenantId),
    Boolean(watchedRentAmount),
    Boolean(watchedStartDate) && Boolean(watchedEndDate),
  ];
  const currentStep = stepFlags.findIndex((done) => !done);

  return (
    <Form<CreateLeaseForm>
      form={form}
      layout="vertical"
      preserve={false}
      onFinish={onCreate}
      initialValues={{
        rentCycle: 'MONTHLY',
        paymentDay: 1,
        autoRenew: true,
        managementFee: 0,
      }}
    >
      <DetailHeader
        title="新建租约"
        sub="提交后预定房间 48 小时；首期租金、管理费与押金全部到账后合同才生效。"
        onBack={() => void navigate('/leases')}
        actions={
          <Space>
            <Button onClick={() => void navigate('/leases')}>取消</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={createMutation.isPending}
            >
              生成首期账单
            </Button>
          </Space>
        }
      />
      <Card style={{ marginBottom: 16 }}>
        <Steps
          responsive
          size="small"
          current={currentStep === -1 ? STEP_LABELS.length : currentStep}
          items={STEP_LABELS.map((title, index) => ({
            title,
            status: stepFlags[index]
              ? 'finish'
              : index === currentStep
                ? 'process'
                : 'wait',
          }))}
        />
      </Card>
      <Alert
        type="info"
        showIcon
        message={
          pricingMode
            ? isManagementMode
              ? '新房源：水电按上游结算价收取，不得加价；经营收益通过管理费体现。'
              : '存量房源：可保留水电差价，不另收管理费。'
            : '请选择房间后确认计费模式。'
        }
        style={{ marginBottom: 16 }}
      />
      <PageCard title="① 选择房间">
        <Form.Item
          name="roomId"
          rules={[{ required: true, message: '请选择房间' }]}
          style={{ marginBottom: 0 }}
        >
          <RoomPicker rooms={vacantRooms} loading={roomsQuery.isLoading} />
        </Form.Item>
      </PageCard>
      <PageCard title="② 选择租客">
        <Form.Item
          name="tenantId"
          label="租客"
          rules={[{ required: true, message: '请选择租客' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="请选择租客"
            options={tenants.map((tenant) => ({
              label: `${tenant.name}（${tenant.phone}）`,
              value: tenant.id,
            }))}
          />
        </Form.Item>
        <Button
          type="link"
          icon={<PlusOutlined />}
          onClick={() => setNewTenantOpen(true)}
        >
          没有该租客？新建租客
        </Button>
      </PageCard>
      <PageCard title="③ 租金与押金">
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item
              name="rentAmount"
              label="每期租金（元）"
              rules={[{ required: true, message: '请输入租金' }]}
            >
              <InputNumber
                min={1}
                precision={2}
                style={{ width: '100%' }}
                onChange={(value) => {
                  if (value != null && value > 0)
                    form.setFieldValue(
                      'roomDepositAmount',
                      roundAmount(value * 2),
                    );
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="roomDepositAmount"
              label="房租押金（元）"
              extra={depositHint}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="keyDepositAmount" label="钥匙押金（元）">
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
      </PageCard>
      <PageCard title="④ 租期与计费">
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[{ required: true, message: '请选择起租日期' }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="endDate"
              label="结束日期"
              rules={[{ required: true, message: '请选择结束日期' }]}
            >
              <DatePicker
                style={{ width: '100%' }}
                disabledDate={(date) => {
                  const start = form.getFieldValue('startDate') as
                    Dayjs | undefined;
                  return start ? date.isBefore(dayjs(start)) : false;
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="rentCycle"
              label="付款周期"
              rules={[{ required: true, message: '请选择付款周期' }]}
            >
              <Select options={enumOptions(RENT_CYCLE)} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="paymentDay"
              label="每期付款日"
              rules={[{ required: true, message: '请输入付款日' }]}
            >
              <InputNumber
                min={1}
                max={31}
                precision={0}
                style={{ width: '100%' }}
              />
            </Form.Item>
          </Col>
          {isManagementMode && (
            <Col xs={24} md={8}>
              <Form.Item
                name="managementFee"
                label="每期管理费（元）"
                rules={[{ required: true, message: '请输入管理费' }]}
              >
                <InputNumber min={0} precision={2} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          )}
          {!isManagementMode && watchedRoomId && (
            <>
              <Col xs={24} md={8}>
                <Form.Item
                  name="waterUnitPrice"
                  label="水费单价（元/吨）"
                  rules={[{ required: true, message: '请输入水费单价' }]}
                >
                  <InputNumber
                    min={0.01}
                    precision={2}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={8}>
                <Form.Item
                  name="powerUnitPrice"
                  label="电费单价（元/度）"
                  rules={[{ required: true, message: '请输入电费单价' }]}
                >
                  <InputNumber
                    min={0.01}
                    precision={2}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              </Col>
            </>
          )}
          <Col xs={24} md={8}>
            <Form.Item name="initialWaterReading" label="初始水表读数（可选）">
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="initialPowerReading" label="初始电表读数（可选）">
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
      </PageCard>
      <PageCard title="其他设置">
        <Form.Item
          name="autoRenew"
          label="到期自动续租"
          valuePropName="checked"
          extra="双方未提出退租时自动转入不定期；关闭则到期等待退租。"
        >
          <Switch />
        </Form.Item>
        <Form.Item name="note" label="备注（可选）">
          <Input.TextArea rows={3} maxLength={200} />
        </Form.Item>
      </PageCard>
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 12,
          paddingBottom: 24,
        }}
      >
        <Button onClick={() => void navigate('/leases')}>取消</Button>
        <Button
          type="primary"
          htmlType="submit"
          loading={createMutation.isPending}
        >
          生成首期账单
        </Button>
      </div>
      {newTenantOpen && (
        <TenantFormModal
          onClose={() => setNewTenantOpen(false)}
          onCreated={(tenant: Tenant) => {
            void tenantsQuery
              .refetch()
              .then(() => form.setFieldValue('tenantId', tenant.id));
          }}
        />
      )}
    </Form>
  );
}
