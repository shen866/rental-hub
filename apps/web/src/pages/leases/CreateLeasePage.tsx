import { useEffect, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Divider,
  Form,
  Input,
  InputNumber,
  Radio,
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
  useFeeTypesControllerList,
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
import LeaseFeeList from './LeaseFeeList';
import RoomPicker from './RoomPicker';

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
  /** 到期是否自动续租（缺省开启，到期自动转入不定期） */
  autoRenew?: boolean;
  note?: string;
  fees?: { feeTypeId: string; amount: number }[];
}

const STEP_LABELS = ['选择房间', '选择租客', '租金与押金', '租期与附加费'];

/** 金额保留两位小数。 */
function roundAmount(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 新建租约页：分区卡片承载选房、租客、租金押金与租期，底部统一提交。 */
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

  const tenantsQuery = useTenantsControllerList({ pageSize: 1000 });
  const tenants = tenantsQuery.data?.data?.items ?? [];

  const feeTypesQuery = useFeeTypesControllerList();
  const feeTypes = feeTypesQuery.data?.data ?? [];

  const watchedRoomId = Form.useWatch('roomId', form);
  const watchedTenantId = Form.useWatch('tenantId', form);
  const watchedRentAmount = Form.useWatch('rentAmount', form);
  const watchedDeposit = Form.useWatch('roomDepositAmount', form);
  const watchedWaterUnitPrice = Form.useWatch('waterUnitPrice', form);
  const watchedPowerUnitPrice = Form.useWatch('powerUnitPrice', form);
  const watchedStartDate = Form.useWatch('startDate', form);
  const watchedEndDate = Form.useWatch('endDate', form);

  // 选中房间后，若租金尚未填写则带出目标租金，并按两个月房租预填押金
  useEffect(() => {
    if (!watchedRoomId) return;
    if (form.getFieldValue('rentAmount')) return;
    const targetRent = rooms.find(
      (room) => room.id === watchedRoomId,
    )?.targetRent;
    if (!targetRent || targetRent <= 0) return;
    form.setFieldsValue({
      rentAmount: targetRent,
      roomDepositAmount: roundAmount(targetRent * 2),
    });
  }, [watchedRoomId, rooms, form]);

  const createMutation = useLeasesControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        const lease = resp.data as LeaseDetailResponseDto & {
          warning?: string;
        };
        message.success('签约成功');
        const goDetail = () => void navigate(`/leases/${lease.id}`);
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
      ...(values.fees && values.fees.length > 0
        ? {
            fees: values.fees.map((fee) => ({
              feeTypeId: fee.feeTypeId,
              amount: fee.amount,
            })),
          }
        : {}),
    };
    createMutation.mutate({ data: dto });
  };

  // 押金默认计算与提示
  const expectedDeposit = watchedRentAmount
    ? roundAmount(watchedRentAmount * 2)
    : 0;
  const depositHint =
    watchedRentAmount != null && watchedRentAmount > 0
      ? watchedDeposit != null && watchedDeposit !== expectedDeposit
        ? {
            text: `已手动修改（默认应为 ${formatAmount(expectedDeposit)}）`,
            color: '#d97706',
          }
        : {
            text: `已自动按两个月房租计算：${formatAmount(watchedRentAmount)} × 2 = ${formatAmount(expectedDeposit)}`,
            color: '#4f46e5',
          }
      : null;

  const stepFlags = [
    Boolean(watchedRoomId),
    Boolean(watchedTenantId),
    Boolean(watchedRentAmount) &&
      Boolean(watchedWaterUnitPrice) &&
      Boolean(watchedPowerUnitPrice),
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
        status: 'DRAFT',
        rentCycle: 'MONTHLY',
        autoRenew: true,
      }}
    >
      <DetailHeader
        title="新建租约"
        sub="选房间 → 选租客 → 定租金押金 → 定租期。押金默认按两个月房租计算，可直接修改。"
        onBack={() => void navigate('/leases')}
        actions={
          <Space>
            <Button onClick={() => void navigate('/leases')}>取消</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={createMutation.isPending}
            >
              提交签约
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
        message="按 ①~④ 依次填写即可；押金会自动按两个月房租计算，可直接修改。"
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
          style={{ paddingLeft: 0 }}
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
                className="mono"
                onChange={(value) => {
                  if (value != null && value > 0) {
                    form.setFieldValue(
                      'roomDepositAmount',
                      roundAmount(value * 2),
                    );
                  }
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="roomDepositAmount"
              label="房租押金（元）"
              extra={
                depositHint ? (
                  <span style={{ color: depositHint.color }}>
                    {depositHint.text}
                  </span>
                ) : undefined
              }
            >
              <InputNumber
                min={0}
                precision={2}
                style={{ width: '100%' }}
                className="mono"
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="keyDepositAmount" label="钥匙押金（元）">
              <InputNumber
                min={0}
                precision={2}
                style={{ width: '100%' }}
                className="mono"
              />
            </Form.Item>
          </Col>
        </Row>
      </PageCard>

      <PageCard title="④ 租期与附加费">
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
              name="waterUnitPrice"
              label="水费单价（元/吨）"
              rules={[{ required: true, message: '请输入水费单价' }]}
            >
              <InputNumber
                min={1}
                precision={2}
                style={{ width: '100%' }}
                className="mono"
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
                min={1}
                precision={2}
                style={{ width: '100%' }}
                className="mono"
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="initialWaterReading" label="初始水表读数（可选）">
              <InputNumber
                min={0}
                precision={2}
                style={{ width: '100%' }}
                className="mono"
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="initialPowerReading" label="初始电表读数（可选）">
              <InputNumber
                min={0}
                precision={2}
                style={{ width: '100%' }}
                className="mono"
              />
            </Form.Item>
          </Col>
        </Row>
        <Divider style={{ margin: '0 0 16px' }}>附加费</Divider>
        {feeTypes.length === 0 && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="尚无附加费类型，请先在「组织管理 → 附加费类型」中添加。"
          />
        )}
        <LeaseFeeList feeTypes={feeTypes} />
      </PageCard>

      <PageCard title="其他设置">
        <Row gutter={16}>
          <Col xs={24} md={12}>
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
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="autoRenew"
              label="到期自动续租"
              valuePropName="checked"
              extra="双方未提出退租时自动转入「不定期」；关闭则到期转为已到期等待退租。"
            >
              <Switch />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="note" label="备注（可选）">
          <Input.TextArea
            rows={3}
            maxLength={200}
            placeholder="如：朋友介绍、特殊约定等"
          />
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
          提交签约
        </Button>
      </div>

      {newTenantOpen && (
        <TenantFormModal
          onClose={() => setNewTenantOpen(false)}
          onCreated={(tenant: Tenant) => {
            void tenantsQuery.refetch().then(() => {
              form.setFieldValue('tenantId', tenant.id);
            });
          }}
        />
      )}
    </Form>
  );
}
