import dayjs from 'dayjs';
import { Button, Form, Popup, Switch, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  useRoomsControllerListOptions,
  useTenantsControllerCreate,
  useTenantsControllerList,
  type Room,
  type Tenant,
} from '@rental-hub/api-client';
import type { CreateLeaseDtoRentCycle } from '@rental-hub/api-client';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseFeeFields from '../../components/LeaseFeeFields';
import { toLeaseFeeInputs, type LeaseFeeFormValue } from '../../lib/lease-fees';
import TenantPickerField from './TenantPickerField';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import workflowStyles from '../../styles/workflow.module.css';

interface LeaseForm {
  tenantId: string[];
  startDate: string;
  endDate: string;
  rentCycle: CreateLeaseDtoRentCycle[];
  paymentDay: string;
  rentAmount: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  roomDepositAmount: string;
  initialWaterReading: string;
  initialPowerReading: string;
  autoRenew: boolean;
  note?: string;
  fees?: LeaseFeeFormValue[];
}

const leaseStepFields: Array<Array<keyof LeaseForm>> = [
  ['tenantId', 'startDate', 'endDate', 'autoRenew'],
  [
    'rentCycle',
    'paymentDay',
    'rentAmount',
    'roomDepositAmount',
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

  const [step, setStep] = useState(0);
  const [tenantCreateVisible, setTenantCreateVisible] = useState(false);
  const [createdTenants, setCreatedTenants] = useState<Tenant[]>([]);

  useEffect(() => {
    if (!visible) return;
    setStep(0);
    setTenantCreateVisible(false);
    setCreatedTenants([]);
    form.setFieldsValue({
      tenantId: [],
      startDate: initialStartDate || today(),
      endDate: initialEndDate || '',
      rentCycle: ['MONTHLY'],
      paymentDay: String(dayjs(initialStartDate || today()).date()),
      rentAmount: '',
      waterUnitPrice: '',
      powerUnitPrice: '',
      roomDepositAmount: '',
      initialWaterReading: '',
      initialPowerReading: '',
      autoRenew: true,
      note: '',
      fees: [],
    });
  }, [form, visible, initialStartDate, initialEndDate]);
  const { user } = useAuth();
  const canViewTenants = hasPermission(user, 'lease:view');
  const canManageTenants = hasPermission(user, 'lease:manage');
  const tenants = useTenantsControllerList(
    { pageSize: 1000 },
    {
      query: { enabled: visible && canViewTenants },
    },
  );
  useEffect(() => {
    if (!visible || !room) return;
    const rent = room.targetRent ?? 0;
    if (!form.getFieldValue('rentAmount') && rent > 0) {
      form.setFieldValue('rentAmount', String(rent));
      form.setFieldValue('roomDepositAmount', String(rent * 2));
    }
  }, [form, room, visible]);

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
  /** 将签约表单转换为租约请求。 */
  const submit = (values: LeaseForm) => {
    if (!values.tenantId?.[0]) {
      Toast.show('请选择租客');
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
      waterUnitPrice: Number(values.waterUnitPrice),
      powerUnitPrice: Number(values.powerUnitPrice),
      ...(values.roomDepositAmount
        ? { roomDepositAmount: Number(values.roomDepositAmount) }
        : {}),
      initialWaterReading: Number(values.initialWaterReading),
      initialPowerReading: Number(values.initialPowerReading),
      autoRenew: values.autoRenew,
      ...(values.note?.trim() ? { note: values.note.trim() } : {}),
      fees: toLeaseFeeInputs(values.fees),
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
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>立即签约</h2>
          <div
            className={workflowStyles.workflowStepIndicator}
            aria-label="签约步骤"
          >
            {leaseStepTitles.map((title, index) => (
              <span
                className={`${workflowStyles.workflowStep}${index === step ? ` ${workflowStyles.isCurrent}` : ''}${index < step ? ` ${workflowStyles.isComplete}` : ''}`}
                key={title}
              >
                <span>{index + 1}</span>
                {title}
              </span>
            ))}
          </div>
          {unavailable && (
            <p className={layoutStyles.emptyHint}>
              该房间在所选租期内不可出租，请调整租期或更换房间。
            </p>
          )}
          {availability.isError && (
            <p className={layoutStyles.emptyHint}>
              房间可用性加载失败，请稍后重试。
            </p>
          )}
          <Form
            form={form}
            initialValues={{
              startDate: today(),
              rentCycle: ['MONTHLY'],
              paymentDay: String(dayjs(initialStartDate || today()).date()),
              waterUnitPrice: '',
              powerUnitPrice: '',
              roomDepositAmount: '',
              autoRenew: true,
            }}
            onFinish={submit}
            footer={
              <div className={workflowStyles.workflowFooter}>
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
                  onChange={(value) => {
                    form.setFieldValue(
                      'paymentDay',
                      String(dayjs(value).date()),
                    );
                    if (
                      leaseEnd &&
                      !dayjs(leaseEnd).isAfter(dayjs(value), 'day')
                    ) {
                      form.setFieldValue('endDate', '');
                    }
                  }}
                />
              </Form.Item>
              <Form.Item
                name="endDate"
                label="结束日期"
                dependencies={['startDate']}
                rules={[
                  { required: true, message: '请选择结束日期' },
                  {
                    validator: (_, value: string) =>
                      !value ||
                      dayjs(value).isAfter(
                        dayjs(form.getFieldValue('startDate') as string),
                        'day',
                      )
                        ? Promise.resolve()
                        : Promise.reject(new Error('结束日期必须晚于起租日期')),
                  },
                ]}
              >
                <DateField
                  minDate={dayjs(leaseStart || today())
                    .add(1, 'day')
                    .format('YYYY-MM-DD')}
                />
              </Form.Item>
              <Form.Item
                name="autoRenew"
                label="到期自动续租"
                valuePropName="checked"
                extra="开启后，到期且双方未提出退租时自动转入不定期。"
              >
                <Switch />
              </Form.Item>
            </div>
            <div style={{ display: step === 1 ? 'block' : 'none' }}>
              <Form.Item name="rentCycle" label="付款周期">
                <Selector options={[{ label: '月付', value: 'MONTHLY' }]} />
              </Form.Item>
              <Form.Item
                name="paymentDay"
                label="每期付款日"
                extra="默认与起租日相同"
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
              <Form.Item
                name="waterUnitPrice"
                label="水费单价（元/吨）"
                rules={[{ required: true, message: '请输入水费单价' }]}
              >
                <Input type="number" inputMode="decimal" min={0.01} />
              </Form.Item>
              <Form.Item
                name="powerUnitPrice"
                label="电费单价（元/度）"
                rules={[{ required: true, message: '请输入电费单价' }]}
              >
                <Input type="number" inputMode="decimal" min={0.01} />
              </Form.Item>
              <LeaseFeeFields />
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
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>新增租客</h2>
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
