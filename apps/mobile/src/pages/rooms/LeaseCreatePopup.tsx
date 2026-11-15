import dayjs from 'dayjs';
import {
  Button,
  Form,
  Input,
  Popup,
  Selector,
  Switch,
  Toast,
} from 'antd-mobile';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  useMasterLeasesControllerList,
  useRoomsControllerListOptions,
  useTenantsControllerCreate,
  useTenantsControllerList,
  type MasterLease,
  type Room,
  type Tenant,
} from '@rental-hub/api-client';
import type { CreateLeaseDtoRentCycle } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import TenantPickerField from './TenantPickerField';

interface LeaseForm {
  tenantId: string[];
  startDate: string;
  endDate: string;
  rentCycle: CreateLeaseDtoRentCycle[];
  paymentDay: string;
  rentAmount: string;
  managementFee: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  roomDepositAmount: string;
  keyDepositAmount: string;
  initialWaterReading: string;
  initialPowerReading: string;
  autoRenew: boolean;
  note?: string;
}

const leaseStepFields: Array<Array<keyof LeaseForm>> = [
  ['tenantId', 'startDate', 'endDate'],
  [
    'rentCycle',
    'paymentDay',
    'rentAmount',
    'roomDepositAmount',
    'keyDepositAmount',
    'managementFee',
    'waterUnitPrice',
    'powerUnitPrice',
  ],
  ['initialWaterReading', 'initialPowerReading'],
];

const leaseStepTitles = ['租客与租期', '租金与押金', '入住情况'];

/** 从指定空置房间直接创建租约；计费字段按公寓定价方式显示，与桌面端一致。 */
export default function LeaseCreatePopup({
  room,
  roomId,
  visible,
  onClose,
  initialStartDate,
  initialEndDate,
}: {
  initialStartDate?: string;
  initialEndDate?: string;
  room?: Room;
  roomId: string;
  visible: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<LeaseForm>();
  const leaseStart = Form.useWatch('startDate', form);
  const leaseEnd = Form.useWatch('endDate', form);
  const availability = useRoomsControllerListOptions(
    {
      apartmentId: room?.apartmentId,
      status: 'VACANT',
      pageSize: 1000,
      availableFrom: leaseStart || today(),
      availableTo: leaseEnd || leaseStart || today(),
    },
    { query: { enabled: visible && Boolean(room?.apartmentId) } },
  );
  const unavailable =
    availability.isSuccess &&
    !availability.data.data.items.some((item) => item.id === roomId);

  const [fees, setFees] = useState<{ name: string; amount: string }[]>([]);
  const [step, setStep] = useState(0);
  const [tenantCreateVisible, setTenantCreateVisible] = useState(false);
  const [createdTenants, setCreatedTenants] = useState<Tenant[]>([]);

  useEffect(() => {
    if (!visible) return;
    setFees([]);
    setStep(0);
    setTenantCreateVisible(false);
    setCreatedTenants([]);
    form.setFieldsValue({
      tenantId: [],
      startDate: initialStartDate || today(),
      endDate: initialEndDate || '',
      rentCycle: ['MONTHLY'],
      paymentDay: String(Number(today().slice(-2))),
      rentAmount: '',
      managementFee: '',
      waterUnitPrice: '',
      powerUnitPrice: '',
      roomDepositAmount: '',
      keyDepositAmount: '0',
      initialWaterReading: '',
      initialPowerReading: '',
      autoRenew: true,
      note: '',
    });
  }, [form, visible, initialStartDate, initialEndDate]);
  const { user } = useAuth();
  const canViewTenants = hasPermission(user, 'lease:view');
  const canManageTenants = hasPermission(user, 'lease:manage');
  const canViewMasterLeases = hasPermission(user, 'master_lease:view');
  const tenants = useTenantsControllerList(
    { pageSize: 1000 },
    {
      query: { enabled: visible && canViewTenants },
    },
  );
  const masterLeases = useMasterLeasesControllerList(
    { pageSize: 1000 },
    { query: { enabled: visible && canViewMasterLeases } },
  );

  const pricingMode = room?.apartment?.pricingMode;
  const hasManagementFee = pricingMode !== 'UTILITY_MARGIN';
  const hasUtilityRates = pricingMode !== 'MANAGEMENT_FEE';
  const masterLease = (masterLeases.data?.data.items ?? [])
    .filter((lease: MasterLease) => lease.apartmentId === room?.apartmentId)
    .sort((a, b) => {
      if (a.status === 'ACTIVE' && b.status !== 'ACTIVE') return -1;
      if (b.status === 'ACTIVE' && a.status !== 'ACTIVE') return 1;
      return b.createdAt.localeCompare(a.createdAt);
    })[0];

  useEffect(() => {
    if (!visible || !room) return;
    const rent = room.targetRent ?? 0;
    if (!form.getFieldValue('rentAmount') && rent > 0) {
      form.setFieldValue('rentAmount', String(rent));
      form.setFieldValue('roomDepositAmount', String(rent * 2));
    }
    if (hasUtilityRates && masterLease) {
      if (
        !form.getFieldValue('waterUnitPrice') &&
        masterLease.waterUnitPrice > 0
      )
        form.setFieldValue(
          'waterUnitPrice',
          String(masterLease.waterUnitPrice),
        );
      if (
        !form.getFieldValue('powerUnitPrice') &&
        masterLease.powerUnitPrice > 0
      )
        form.setFieldValue(
          'powerUnitPrice',
          String(masterLease.powerUnitPrice),
        );
    }
  }, [form, hasUtilityRates, masterLease, room, visible]);

  const mutation = useMutation({
    mutationFn: (data: Parameters<typeof leasesControllerCreate>[0]) =>
      leasesControllerCreate(data),
    onSuccess: async ({ data }) => {
      const lease =
        data as import('@rental-hub/api-client').LeaseDetailResponseDto;
      Toast.show({ icon: 'success', content: '签约成功，请查收首期账单' });
      onClose();
      await queryClient.invalidateQueries();
      void navigate(`/leases/${lease.id}`, { replace: true });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const listedTenants = tenants.data?.data.items ?? [];
  const listedTenantIds = new Set(listedTenants.map((tenant) => tenant.id));
  const options = listedTenants
    .map((tenant) => ({
      label: `${tenant.name} · ${tenant.phone}`,
      value: tenant.id,
    }))
    .concat(
      createdTenants
        .filter((tenant) => !listedTenantIds.has(tenant.id))
        .map((tenant) => ({
          label: `${tenant.name} · ${tenant.phone}`,
          value: tenant.id,
        })),
    );
  const createTenant = useTenantsControllerCreate({
    mutation: {
      onSuccess: async ({ data }) => {
        const tenant = data as Tenant;
        setCreatedTenants((current) => [
          ...current.filter((item) => item.id !== tenant.id),
          tenant,
        ]);
        form.setFieldValue('tenantId', [tenant.id]);
        setTenantCreateVisible(false);
        Toast.show({ icon: 'success', content: '租客已创建并选中' });
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const submit = (values: LeaseForm) => {
    if (!values.tenantId?.[0]) {
      Toast.show('请选择租客');
      return;
    }
    const feeRows = fees.filter((fee) => fee.name.trim() || fee.amount);
    if (feeRows.some((fee) => !fee.name.trim() || !fee.amount)) {
      Toast.show('请填写完整的附加费名称和金额');
      return;
    }
    void mutation.mutateAsync({
      roomId,
      tenantId: values.tenantId[0],
      startDate: values.startDate,
      endDate: values.endDate,
      rentCycle: values.rentCycle[0],
      paymentDay: Number(values.paymentDay),
      rentAmount: Number(values.rentAmount),
      ...(hasManagementFee
        ? { managementFee: Number(values.managementFee) }
        : {}),
      ...(hasUtilityRates
        ? {
            waterUnitPrice: Number(values.waterUnitPrice),
            powerUnitPrice: Number(values.powerUnitPrice),
          }
        : {}),
      ...(values.roomDepositAmount
        ? { roomDepositAmount: Number(values.roomDepositAmount) }
        : {}),
      keyDepositAmount: Number(values.keyDepositAmount || 0),
      initialWaterReading: Number(values.initialWaterReading),
      initialPowerReading: Number(values.initialPowerReading),
      autoRenew: values.autoRenew,
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      ...(feeRows.length
        ? {
            fees: feeRows.map((fee) => ({
              name: fee.name.trim(),
              amount: Number(fee.amount),
            })),
          }
        : {}),
    });
  };

  const continueToNextStep = async () => {
    try {
      await form.validateFields(leaseStepFields[step]);
      setStep((current) => current + 1);
    } catch {
      return;
    }
  };

  return (
    <>
      <Popup
        visible={visible && !tenantCreateVisible}
        onMaskClick={() => {
          setTenantCreateVisible(false);
          onClose();
        }}
        onClose={() => {
          setTenantCreateVisible(false);
          onClose();
        }}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">立即签约</h2>
          <p className="popup-subtitle">
            只需填写入住事实；押金留空按两个月租金自动计算。
          </p>
          <div className="workflow-step-indicator" aria-label="签约步骤">
            {leaseStepTitles.map((title, index) => (
              <span
                className={`workflow-step${index === step ? ' is-current' : ''}${index < step ? ' is-complete' : ''}`}
                key={title}
              >
                <span>{index + 1}</span>
                {title}
              </span>
            ))}
          </div>
          {unavailable && (
            <p className="empty-hint">
              该房间在所选租期内不可出租，请调整租期或更换房间。
            </p>
          )}
          {availability.isError && (
            <p className="empty-hint">房间可用性加载失败，请稍后重试。</p>
          )}
          <Form
            form={form}
            initialValues={{
              startDate: today(),
              rentCycle: ['MONTHLY'],
              paymentDay: String(Number(today().slice(-2))),
              managementFee: '0',
              waterUnitPrice: masterLease?.waterUnitPrice?.toString() ?? '',
              powerUnitPrice: masterLease?.powerUnitPrice?.toString() ?? '',
              roomDepositAmount: '',
              keyDepositAmount: '0',
              autoRenew: true,
            }}
            onFinish={submit}
            footer={
              <div className="workflow-footer">
                {step > 0 && (
                  <Button
                    fill="outline"
                    disabled={
                      mutation.isPending ||
                      availability.isFetching ||
                      availability.isError ||
                      unavailable
                    }
                    onClick={() => setStep((current) => current - 1)}
                  >
                    上一步
                  </Button>
                )}
                <Button
                  block
                  color="primary"
                  loading={mutation.isPending}
                  disabled={
                    mutation.isPending ||
                    availability.isFetching ||
                    availability.isError ||
                    unavailable
                  }
                  onClick={() =>
                    step === leaseStepTitles.length - 1
                      ? form.submit()
                      : void continueToNextStep()
                  }
                >
                  {step === leaseStepTitles.length - 1 ? '确认签约' : '下一步'}
                </Button>
              </div>
            }
          >
            <div style={{ display: step === 0 ? 'block' : 'none' }}>
              <Form.Item
                name="tenantId"
                label="租客"
                rules={[{ required: true, message: '请选择租客' }]}
              >
                <TenantPickerField
                  options={options}
                  loading={tenants.isLoading && canViewTenants}
                  error={tenants.error}
                  onRetry={() => void tenants.refetch()}
                  onCreate={
                    canManageTenants
                      ? () => setTenantCreateVisible(true)
                      : undefined
                  }
                />
              </Form.Item>
              <Form.Item
                name="startDate"
                label="起租日期"
                rules={[{ required: true }]}
              >
                <DateField
                  maxDate={dayjs().add(7, 'day').format('YYYY-MM-DD')}
                />
              </Form.Item>
              <Form.Item
                name="endDate"
                label="结束日期"
                rules={[{ required: true, message: '请选择结束日期' }]}
              >
                <DateField />
              </Form.Item>
            </div>
            <div style={{ display: step === 1 ? 'block' : 'none' }}>
              <Form.Item name="rentCycle" label="付款周期">
                <Selector
                  className="mobile-selector"
                  options={[
                    { label: '月付', value: 'MONTHLY' },
                    { label: '季付', value: 'QUARTERLY' },
                    { label: '年付', value: 'YEARLY' },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="paymentDay"
                label="每期付款日"
                extra="默认与起租日相同，可按合同约定调整"
                rules={[{ required: true, message: '请输入每期付款日' }]}
              >
                <Input type="number" inputMode="numeric" min={1} max={31} />
              </Form.Item>
              <Form.Item
                name="rentAmount"
                label="每期租金"
                rules={[{ required: true }]}
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              <Form.Item
                name="roomDepositAmount"
                label="押金总额（留空按 2 个月租金）"
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              <Form.Item name="keyDepositAmount" label="钥匙押金">
                <Input type="number" inputMode="decimal" min={0} />
              </Form.Item>
              {hasManagementFee && (
                <Form.Item
                  name="managementFee"
                  label="每期管理费（元）"
                  rules={[{ required: true, message: '请输入管理费' }]}
                >
                  <Input type="number" inputMode="decimal" min={0.01} />
                </Form.Item>
              )}
              {hasUtilityRates && (
                <>
                  <Form.Item
                    name="waterUnitPrice"
                    label="水费单价（元/吨）"
                    rules={[{ required: true, message: '请输入水费单价' }]}
                    extra={
                      masterLease
                        ? `默认取拿房合同单价 ${masterLease.waterUnitPrice}`
                        : '请填写本租约水费单价'
                    }
                  >
                    <Input type="number" inputMode="decimal" />
                  </Form.Item>
                  <Form.Item
                    name="powerUnitPrice"
                    label="电费单价（元/度）"
                    rules={[{ required: true, message: '请输入电费单价' }]}
                    extra={
                      masterLease
                        ? `默认取拿房合同单价 ${masterLease.powerUnitPrice}`
                        : '请填写本租约电费单价'
                    }
                  >
                    <Input type="number" inputMode="decimal" />
                  </Form.Item>
                </>
              )}
            </div>
            <div style={{ display: step === 2 ? 'block' : 'none' }}>
              <Form.Item
                name="initialWaterReading"
                label="入住当天水表底数（吨）"
                rules={[{ required: true, message: '请填写水表底数' }]}
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              <Form.Item
                name="initialPowerReading"
                label="入住当天电表底数（度）"
                rules={[{ required: true, message: '请填写电表底数' }]}
              >
                <Input type="number" inputMode="decimal" />
              </Form.Item>
              <div style={{ marginTop: 16 }}>
                <div className="metric-label" style={{ marginBottom: 8 }}>
                  其他固定费用（可选）
                </div>
                {fees.map((fee, index) => (
                  <div
                    key={index}
                    style={{ display: 'flex', gap: 8, marginBottom: 8 }}
                  >
                    <Input
                      placeholder="名称，如宽带费"
                      value={fee.name}
                      onChange={(value) =>
                        setFees((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, name: value } : item,
                          ),
                        )
                      }
                    />
                    <Input
                      type="number"
                      inputMode="decimal"
                      placeholder="每期金额"
                      value={fee.amount}
                      onChange={(value) =>
                        setFees((prev) =>
                          prev.map((item, i) =>
                            i === index ? { ...item, amount: value } : item,
                          ),
                        )
                      }
                    />
                    <Button
                      size="mini"
                      color="danger"
                      fill="none"
                      onClick={() =>
                        setFees((prev) => prev.filter((_, i) => i !== index))
                      }
                    >
                      删除
                    </Button>
                  </div>
                ))}
                <Button
                  size="mini"
                  fill="outline"
                  onClick={() =>
                    setFees((prev) => [...prev, { name: '', amount: '' }])
                  }
                >
                  添加固定费用
                </Button>
              </div>
              <Form.Item
                name="autoRenew"
                label="到期自动续租"
                valuePropName="checked"
                extra="开启后，到期且双方未提出退租时自动转入不定期。"
              >
                <Switch />
              </Form.Item>
              <Form.Item name="note" label="备注（可选）">
                <Input maxLength={200} />
              </Form.Item>
            </div>
          </Form>
        </div>
      </Popup>
      <Popup
        visible={tenantCreateVisible}
        onClose={() => setTenantCreateVisible(false)}
        onMaskClick={() => setTenantCreateVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">新增租客</h2>
          <Form
            onFinish={(values: { name: string; phone: string }) =>
              createTenant.mutate({ data: values })
            }
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={createTenant.isPending}
                disabled={createTenant.isPending}
              >
                创建并用于签约
              </Button>
            }
          >
            <Form.Item name="name" label="姓名" rules={[{ required: true }]}>
              <Input maxLength={50} />
            </Form.Item>
            <Form.Item
              name="phone"
              label="手机号"
              rules={[
                { required: true },
                { pattern: /^1\d{10}$/, message: '请输入有效的手机号' },
              ]}
            >
              <Input inputMode="tel" maxLength={11} />
            </Form.Item>
          </Form>
        </div>
      </Popup>
    </>
  );
}
