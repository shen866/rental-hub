import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import { Input, Button, Form, Switch, Toast, NavBar } from 'antd-mobile';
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
import usePageBack from '../../hooks/usePageBack';
import DateField from '../../components/DateField';
import { getErrorMessage, today } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseFeeFields from './LeaseFeeFields';
import { toLeaseFeeInputs, type LeaseFeeFormValue } from './lease-fees';
import LeaseTenantCreatePopup from './LeaseTenantCreatePopup';
import TenantPickerField from './TenantPickerField';
import fieldStyles from '../../styles/fields.module.css';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';
import workflowStyles from '../../styles/workflow.module.css';

interface LeaseForm {
  tenantId: string[];
  startDate: string;
  endDate: string;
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
    'paymentDay',
    'rentAmount',
    'roomDepositAmount',
    'waterUnitPrice',
    'powerUnitPrice',
  ],
  ['initialWaterReading', 'initialPowerReading'],
];

const leaseStepTitles = ['租客与租期', '租金与押金', '入住情况'];

/** 校验租期、租金和读数后提交签约。 */
export default function LeaseCreateForm({
  room,
  initialStartDate,
  initialEndDate,
}: {
  initialStartDate?: string;
  initialEndDate?: string;
  room: Room;
}) {
  const goBack = usePageBack();
  const roomId = room.id;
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
    { query: { enabled: Boolean(room.apartmentId) } },
  );
  const unavailable =
    availability.isSuccess &&
    !availability.data.data.items.some((item) => item.id === roomId);

  const [step, setStep] = useState(0);
  const [tenantCreateVisible, setTenantCreateVisible] = useState(false);
  const [createdTenants, setCreatedTenants] = useState<Tenant[]>([]);

  useEffect(() => {
    setStep(0);
    setTenantCreateVisible(false);
    setCreatedTenants([]);
    form.setFieldsValue({
      tenantId: [],
      startDate: initialStartDate || today(),
      endDate: initialEndDate || '',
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
  }, [form, initialStartDate, initialEndDate]);
  const { user } = useAuth();
  const canViewTenants = hasPermission(user, 'lease:view');
  const canManageTenants = hasPermission(user, 'lease:manage');
  const tenants = useTenantsControllerList(
    { pageSize: 1000 },
    {
      query: { enabled: canViewTenants },
    },
  );
  useEffect(() => {
    const rent = room.targetRent ?? 0;
    if (!form.getFieldValue('rentAmount') && rent > 0) {
      form.setFieldValue('rentAmount', String(rent));
      form.setFieldValue('roomDepositAmount', String(rent * 2));
    }
  }, [form, room]);

  const mutation = useMutation({
    mutationFn: (data: Parameters<typeof leasesControllerCreate>[0]) =>
      leasesControllerCreate(data),
    onSuccess: async ({ data }) => {
      const lease =
        data as import('@rental-hub/api-client').LeaseDetailResponseDto;
      Toast.show({ icon: 'success', content: '签约成功，请查收首期账单' });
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
    if (mutation.isPending) return;
    mutation.mutate({
      roomId,
      tenantId: values.tenantId[0],
      startDate: values.startDate,
      endDate: values.endDate,
      rentCycle: 'MONTHLY',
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
      <header className={headerStyles.pageHeader}>
        <NavBar
          className={headerStyles.pageHeaderNav}
          onBack={() => goBack(`/rooms/${roomId}`)}
        >
          <h1>创建租约</h1>
        </NavBar>
      </header>
      <p className={layoutStyles.emptyHint}>
        {room.apartment?.name} {room.roomNo}
      </p>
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
                size="small"
                fill="outline"
                disabled={
                  mutation.isPending ||
                  availability.isFetching ||
                  availability.isError ||
                  unavailable
                }
                onClick={() => setStep((current) => current - 1)}
              >
                <LeftOutline aria-hidden="true" />
                上一步
              </Button>
            )}
            <Button
              size="middle"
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
              <span aria-hidden="true">
                {step < leaseStepTitles.length - 1 ? (
                  <RightOutline />
                ) : (
                  <CheckOutline />
                )}
              </span>
              {step === leaseStepTitles.length - 1 ? '确认签约' : '下一步'}
            </Button>
          </div>
        }
      >
        <div hidden={step !== 0}>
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
                form.setFieldValue('paymentDay', String(dayjs(value).date()));
                if (leaseEnd && !dayjs(leaseEnd).isAfter(dayjs(value), 'day')) {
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
        <div hidden={step !== 1}>
          <Form.Item label="付款周期">月付</Form.Item>
          <Form.Item
            name="paymentDay"
            label="每期付款日"
            extra="默认与起租日相同"
            rules={[{ required: true, message: '请输入每期付款日' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
            />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label="每期租金"
            rules={[{ required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="roomDepositAmount"
            label="押金总额（留空按 2 个月租金）"
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="waterUnitPrice"
            label="水费单价（元/吨）"
            rules={[{ required: true, message: '请输入水费单价' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
              min={0.01}
            />
          </Form.Item>
          <Form.Item
            name="powerUnitPrice"
            label="电费单价（元/度）"
            rules={[{ required: true, message: '请输入电费单价' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
              min={0.01}
            />
          </Form.Item>
          <Form.Item name="fees" noStyle>
            <LeaseFeeFields />
          </Form.Item>
        </div>
        <div hidden={step !== 2}>
          <Form.Item
            name="initialWaterReading"
            label="入住当天水表底数（吨）"
            rules={[{ required: true, message: '请填写水表底数' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="initialPowerReading"
            label="入住当天电表底数（度）"
            rules={[{ required: true, message: '请填写电表底数' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item name="note" label="备注（可选）">
            <Input className={fieldStyles.fieldInput} maxLength={200} />
          </Form.Item>
        </div>
      </Form>
      <LeaseTenantCreatePopup
        visible={tenantCreateVisible}
        pending={createTenant.isPending}
        onClose={() => setTenantCreateVisible(false)}
        onCreate={(data) => createTenant.mutate({ data })}
      />
    </>
  );
}
