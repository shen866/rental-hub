import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Collapse,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Switch,
} from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import dayjs, { type Dayjs } from 'dayjs';
import {
  useApartmentsControllerList,
  useLeasesControllerCreate,
  useMasterLeasesControllerList,
  useRoomsControllerListOptions,
  useTenantsControllerList,
  type CreateLeaseDto,
  type LeaseDetailResponseDto,
  type MasterLease,
  type Tenant,
} from '@rental-hub/api-client';
import { enumOptions, RENT_CYCLE } from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { formatAmount } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import { DetailHeader, PageCard } from '../../components';
import { TenantFormModal } from '../../components/TenantFormModal';
import RoomPicker from './RoomPicker';
import { LeaseFeeFields } from './LeaseFeeFields';

interface LeaseFeeFormValue {
  name?: string;
  amount?: number;
}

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
  fees?: LeaseFeeFormValue[];
}

function roundAmount(value: number) {
  return Math.round(value * 100) / 100;
}

/** 从公寓现有拿房合同取默认单价：生效中的优先，其次取最近创建的。 */
function pickMasterLease(
  leases: MasterLease[],
  apartmentId: string | undefined,
): MasterLease | undefined {
  if (!apartmentId) return undefined;
  return leases
    .filter((lease) => lease.apartmentId === apartmentId)
    .sort((a, b) => {
      if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1;
      if (b.status === 'ACTIVE' && a.status !== 'ACTIVE') return 1;
      return b.createdAt.localeCompare(a.createdAt);
    })[0];
}

/** 录入已签租约：只让用户填入住事实，单价/付款日/押金按上下文预填。 */
export default function CreateLeasePage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const showError = useErrorMessage();
  const [form] = Form.useForm<CreateLeaseForm>();
  const [newTenantOpen, setNewTenantOpen] = useState(false);

  const leaseStart = Form.useWatch('startDate', form);
  const leaseEnd = Form.useWatch('endDate', form);
  const roomsQuery = useRoomsControllerListOptions({
    availableFrom:
      leaseStart?.format('YYYY-MM-DD') ?? dayjs().format('YYYY-MM-DD'),
    availableTo:
      leaseEnd?.format('YYYY-MM-DD') ??
      leaseStart?.format('YYYY-MM-DD') ??
      dayjs().format('YYYY-MM-DD'),
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const rooms = roomsQuery.data?.data?.items ?? [];
  const vacantRooms = rooms.filter((room) => room.status === 'VACANT');

  const apartmentsQuery = useApartmentsControllerList({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartments = apartmentsQuery.data?.data?.items ?? [];
  const masterLeasesQuery = useMasterLeasesControllerList({ pageSize: 1000 });
  const masterLeases = useMemo(
    () => masterLeasesQuery.data?.data?.items ?? [],
    [masterLeasesQuery.data],
  );

  const tenantsQuery = useTenantsControllerList({ pageSize: 1000 });
  const tenants = tenantsQuery.data?.data?.items ?? [];

  const watchedRoomId = Form.useWatch('roomId', form);
  const watchedRentAmount = Form.useWatch('rentAmount', form);
  const watchedDeposit = Form.useWatch('roomDepositAmount', form);

  const selectedRoom = rooms.find((room) => room.id === watchedRoomId);
  const pricingMode =
    apartments.find((apartment) => apartment.id === selectedRoom?.apartmentId)
      ?.pricingMode ?? 'UTILITY_MARGIN_AND_MANAGEMENT_FEE';
  const hasManagementFee = pricingMode !== 'UTILITY_MARGIN';
  const hasUtilityRates = pricingMode !== 'MANAGEMENT_FEE';
  const selectedMasterLease = pickMasterLease(
    masterLeases,
    selectedRoom?.apartmentId,
  );

  const fillLeaseDefaults = () => {
    const targetRent = selectedRoom?.targetRent;
    if (targetRent && targetRent > 0 && !form.getFieldValue('rentAmount')) {
      form.setFieldsValue({
        rentAmount: targetRent,
        roomDepositAmount: roundAmount(targetRent * 2),
      });
    }
    if (hasUtilityRates && selectedMasterLease) {
      form.setFieldsValue({
        ...(selectedMasterLease.waterUnitPrice > 0
          ? { waterUnitPrice: selectedMasterLease.waterUnitPrice }
          : {}),
        ...(selectedMasterLease.powerUnitPrice > 0
          ? { powerUnitPrice: selectedMasterLease.powerUnitPrice }
          : {}),
      });
    }
  };

  useEffect(fillLeaseDefaults, [
    selectedRoom,
    selectedMasterLease,
    hasUtilityRates,
    form,
  ]);

  const fillDates = (start: Dayjs | undefined) => {
    if (!start) return;
    const currentEnd = form.getFieldValue('endDate') as Dayjs | undefined;
    form.setFieldsValue({
      paymentDay: start.date(),
      endDate: currentEnd ?? start.add(1, 'year'),
    });
  };

  const createMutation = useLeasesControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        const lease = resp.data as LeaseDetailResponseDto & {
          warning?: string;
        };
        message.success('合同已生效');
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
    const fees = (values.fees ?? [])
      .filter((fee) => fee.name?.trim() && fee.amount != null)
      .map((fee) => ({ name: fee.name.trim(), amount: fee.amount }));
    const dto: CreateLeaseDto = {
      roomId: values.roomId,
      tenantId: values.tenantId,
      startDate: values.startDate.format('YYYY-MM-DD'),
      endDate: values.endDate.format('YYYY-MM-DD'),
      rentCycle: values.rentCycle as CreateLeaseDto['rentCycle'],
      paymentDay: values.paymentDay,
      rentAmount: values.rentAmount,
      ...(hasManagementFee ? { managementFee: values.managementFee } : {}),
      ...(hasUtilityRates
        ? {
            waterUnitPrice: values.waterUnitPrice,
            powerUnitPrice: values.powerUnitPrice,
          }
        : {}),
      roomDepositAmount: values.roomDepositAmount ?? 0,
      keyDepositAmount: values.keyDepositAmount ?? 0,
      initialWaterReading: values.initialWaterReading,
      initialPowerReading: values.initialPowerReading,
      autoRenew: values.autoRenew ?? true,
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      ...(fees.length ? { fees } : {}),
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
      : '默认按两个月房租自动计算';

  return (
    <Form<CreateLeaseForm>
      form={form}
      layout="vertical"
      preserve={false}
      onFinish={onCreate}
      initialValues={{
        rentCycle: 'MONTHLY',
        autoRenew: true,
        fees: [],
      }}
    >
      <DetailHeader
        title="新建租约"
        sub="只需填写入住事实；单价、付款日和押金会按公寓与房间自动预填。合同录入后即记为已出租，账单单独记录收款。"
        onBack={() => void navigate('/leases')}
        actions={
          <Space>
            <Button onClick={() => void navigate('/leases')}>取消</Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={createMutation.isPending}
              disabled={
                roomsQuery.isFetching || roomsQuery.isError || !selectedRoom
              }
            >
              生成首期账单
            </Button>
          </Space>
        }
      />

      <Card style={{ marginBottom: 16 }}>
        <Row gutter={16}>
          <Col xs={24} md={14}>
            <Form.Item
              name="roomId"
              label="房间"
              rules={[
                { required: true, message: '请选择房间' },
                {
                  validator: (_, value: string) =>
                    !value || vacantRooms.some((room) => room.id === value)
                      ? Promise.resolve()
                      : Promise.reject(
                          new Error('该房间在所选租期内不可出租，请重新选择'),
                        ),
                },
              ]}
              style={{ marginBottom: 0 }}
            >
              <RoomPicker rooms={vacantRooms} loading={roomsQuery.isLoading} />
            </Form.Item>
          </Col>
          <Col xs={24} md={10}>
            <Form.Item
              name="tenantId"
              label="租客"
              rules={[{ required: true, message: '请选择租客' }]}
              style={{ marginBottom: 8 }}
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
          </Col>
        </Row>
      </Card>

      <PageCard title="租期、租金与押金">
        <Row gutter={16}>
          <Col xs={24} md={6}>
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[{ required: true, message: '请选择起租日期' }]}
            >
              <DatePicker
                style={{ width: '100%' }}
                onChange={(value) => fillDates(value ?? undefined)}
                disabledDate={(date) =>
                  date.isAfter(dayjs().add(7, 'day'), 'day')
                }
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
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
          <Col xs={24} md={6}>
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
                  if (
                    value != null &&
                    value > 0 &&
                    !form.isFieldTouched('roomDepositAmount')
                  )
                    form.setFieldValue(
                      'roomDepositAmount',
                      roundAmount(value * 2),
                    );
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={6}>
            <Form.Item
              name="roomDepositAmount"
              label="押金总额（元）"
              extra={depositHint}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
        {selectedRoom && (
          <Alert
            type="info"
            showIcon
            message={
              hasManagementFee && hasUtilityRates
                ? '本租约可同时约定管理费和水电单价。'
                : hasManagementFee
                  ? '本租约收取管理费；水电费用按成本计入。'
                  : '本租约按合同水电单价计费。'
            }
          />
        )}
      </PageCard>

      <PageCard title="入住表底数">
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="请按入住当天的表底数填写"
          description="空置期间可能产生用量，不能沿用上一任租客的最后读数；首次账单将从这里起算。"
        />
        <Row gutter={16}>
          <Col xs={24} md={8}>
            <Form.Item
              name="initialWaterReading"
              label="水表底数（吨）"
              rules={[{ required: true, message: '请填写入住当天水表底数' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item
              name="initialPowerReading"
              label="电表底数（度）"
              rules={[{ required: true, message: '请填写入住当天电表底数' }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
      </PageCard>

      <Collapse
        ghost
        items={[
          {
            key: 'more',
            label: '更多设置（可选：管理费、水电单价、钥匙押金、附加费、备注）',
            forceRender: true,
            children: (
              <PageCard>
                <Row gutter={16}>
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
                      extra="默认随起租日"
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
                  {hasManagementFee && (
                    <Col xs={24} md={8}>
                      <Form.Item
                        name="managementFee"
                        label="每期管理费（元）"
                        rules={[{ required: true, message: '请输入管理费' }]}
                      >
                        <InputNumber
                          min={0.01}
                          precision={2}
                          style={{ width: '100%' }}
                        />
                      </Form.Item>
                    </Col>
                  )}
                  {hasUtilityRates && watchedRoomId && (
                    <>
                      <Col xs={24} md={8}>
                        <Form.Item
                          name="waterUnitPrice"
                          label="水费单价（元/吨）"
                          rules={[
                            { required: true, message: '请输入水费单价' },
                          ]}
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
                          rules={[
                            { required: true, message: '请输入电费单价' },
                          ]}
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
                    <Form.Item
                      name="keyDepositAmount"
                      label="钥匙押金（元）"
                      extra="不收可留空"
                    >
                      <InputNumber
                        min={0}
                        precision={2}
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                  </Col>
                </Row>
                <Form.Item
                  name="autoRenew"
                  label="到期自动续租"
                  valuePropName="checked"
                  extra="双方未提出退租时自动转入不定期；关闭则到期等待退租。"
                >
                  <Switch />
                </Form.Item>
                <Form.Item label="其他固定费用（可选）">
                  <LeaseFeeFields />
                </Form.Item>
                <Form.Item name="note" label="备注（可选）">
                  <Input.TextArea rows={2} maxLength={200} />
                </Form.Item>
              </PageCard>
            ),
          },
        ]}
      />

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
          disabled={
            roomsQuery.isFetching || roomsQuery.isError || !selectedRoom
          }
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
