import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import dayjs from 'dayjs';
import {
  TextArea,
  Input,
  Button,
  Form,
  Switch,
  Toast,
  NavBar,
} from 'antd-mobile';
import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  useRoomsControllerListOptions,
  tenantsControllerCreate,
  getTenantsControllerListQueryKey,
  useTenantsControllerList,
  type Room,
} from '@rental-hub/api-client';
import { amountRule } from '../../lib/amount-rule';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import usePageBack from '../../hooks/usePageBack';
import DateField from '../../components/DateField';
import DescriptionList from '../../components/DescriptionList';
import { formatMoney, getErrorMessage, today } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import LeaseFeeFields from './LeaseFeeFields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  type LeaseFeeFormValue,
} from './lease-fees';
import PickerField from '../../components/PickerField';
import EntityPicker from '../../components/EntityPicker';
import styles from './LeaseCreateForm.module.css';
import fieldStyles from '../../styles/fields.module.css';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';
import LeaseAgreementSteps, { leaseStepTitles } from './LeaseAgreementSteps';
import LeaseTermOptions from './LeaseTermOptions';

const cycles = [
  { value: 'MONTHLY', label: '月付', months: 1, rent: '每月租金' },
  { value: 'QUARTERLY', label: '季付', months: 3, rent: '每季租金' },
  { value: 'YEARLY', label: '年付', months: 12, rent: '每年租金' },
] as const;

interface LeaseForm {
  rentCycle: Array<(typeof cycles)[number]['value']>;
  tenantName: string;
  tenantPhone: string;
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

type TenantOption = { value: string; label: string };
type SigningState = {
  bookingContact?: { id?: string; name?: string | null; phone?: string | null };
  signingDraft?: {
    roomId: string;
    apartmentId: string;
    waterPriceOverridden: boolean;
    powerPriceOverridden: boolean;
    values: Partial<LeaseForm>;
    selectedTenant?: TenantOption;
    step: number;
  };
};

const leaseStepFields: Array<Array<keyof LeaseForm>> = [
  ['startDate', 'endDate', 'autoRenew'],
  [
    'rentCycle',
    'paymentDay',
    'rentAmount',
    'roomDepositAmount',
    'waterUnitPrice',
    'powerUnitPrice',
    'fees',
  ],
  ['initialWaterReading', 'initialPowerReading'],
];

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
  const desktop = useDesktopLayout();
  const goBack = usePageBack();
  const roomId = room.id;
  const location = useLocation();
  const state = location.state as SigningState | null;
  const contact = state?.bookingContact;
  const draft = state?.signingDraft;
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<LeaseForm>();
  const [step, setStep] = useState(
    draft && draft.apartmentId !== room.apartmentId
      ? Math.min(draft.step, 1)
      : Math.min(draft?.step ?? 0, 2),
  );
  const [selectedTenant, setSelectedTenant] = useState(draft?.selectedTenant);
  const [feesExpanded, setFeesExpanded] = useState(
    Boolean(draft?.values.fees?.length),
  );
  const termFields = useRef<HTMLDivElement>(null);
  const leaseStart = Form.useWatch('startDate', form);
  const selectedCycle = Form.useWatch('rentCycle', form);
  const cycle =
    cycles.find(({ value }) => value === selectedCycle?.[0]) ?? cycles[0];
  const leaseEnd = Form.useWatch('endDate', form);
  const availability = useRoomsControllerListOptions(
    {
      roomId,
      status: 'VACANT',
      pageSize: 1,
      availableFrom: leaseStart || today(),
      availableTo: leaseEnd || leaseStart || today(),
    },
    { query: { enabled: Boolean(room.apartmentId) } },
  );
  const unavailable =
    availability.isSuccess &&
    !availability.data.data.items.some((item) => item.id === roomId);

  const canViewTenants = hasPermission(user, 'lease:view');
  const tenants = useTenantsControllerList(
    { pageSize: 1000 },
    {
      query: { enabled: canViewTenants },
    },
  );
  const mutation = useMutation({
    mutationFn: async (values: LeaseForm) => {
      let tenantId = selectedTenant?.value;
      if (!tenantId) {
        const { data: tenant } = await tenantsControllerCreate({
          name: values.tenantName.trim(),
          phone: values.tenantPhone,
        });
        if (!tenant) throw new Error('未取得新租客资料，请检查租客档案');
        tenantId = tenant.id;
        setSelectedTenant({
          value: tenant.id,
          label: `${tenant.name} · ${tenant.phone}`,
        });
        void queryClient.invalidateQueries({
          queryKey: getTenantsControllerListQueryKey(),
        });
      }
      return leasesControllerCreate({
        bookingId: contact?.id,
        roomId,
        tenantId,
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
    },
    onSuccess: async ({ data }) => {
      const lease =
        data as import('@rental-hub/api-client').LeaseDetailResponseDto;
      Toast.show({ icon: 'success', content: '签约成功，请查收首期账单' });
      await queryClient.invalidateQueries();
      void navigate(`/leases/${lease.id}`, { replace: true });
    },
    onError: (error) => {
      void availability.refetch();
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const options = (tenants.data?.data.items ?? []).map((tenant) => ({
    value: tenant.id,
    label: `${tenant.name} · ${tenant.phone}`,
  }));
  const tenantPicker = canViewTenants && (
    <EntityPicker
      title="租客"
      placeholder="从已有租客选择"
      triggerVariant={selectedTenant ? undefined : 'text'}
      options={options}
      selectedOption={selectedTenant}
      value={selectedTenant ? [selectedTenant.value] : []}
      loading={tenants.isLoading}
      error={tenants.error}
      onRetry={() => void tenants.refetch()}
      onChange={([id]) =>
        setSelectedTenant(options.find((option) => option.value === id))
      }
    />
  );

  /** 把当前合同留在原历史记录，选房和浏览器返回均可恢复输入。 */
  function changeRoom() {
    const values = form.getFieldsValue(true) as Partial<LeaseForm>;
    const nextState: SigningState = {
      bookingContact: contact,
      signingDraft: {
        roomId,
        apartmentId: room.apartmentId,
        selectedTenant,
        step,
        values,
        waterPriceOverridden:
          !!values.waterUnitPrice &&
          Number(values.waterUnitPrice) !==
            room.apartment?.defaultWaterUnitPrice,
        powerPriceOverridden:
          !!values.powerUnitPrice &&
          Number(values.powerUnitPrice) !==
            room.apartment?.defaultPowerUnitPrice,
      },
    };
    const search = new URLSearchParams();
    if (leaseStart) search.set('availableFrom', leaseStart);
    if (leaseEnd) search.set('availableTo', leaseEnd);
    void navigate(
      { pathname: location.pathname, search: search.toString() },
      { replace: true, state: nextState },
    );
    void navigate(
      { pathname: '/rooms', search: search.toString() },
      { state: nextState },
    );
  }

  function editTerm() {
    setStep(0);
    requestAnimationFrame(() => termFields.current?.focus());
  }

  const review = form.getFieldsValue(true) as Partial<LeaseForm>;
  const reviewGroups =
    step === 3
      ? [
          [
            {
              label: '房间',
              value: `${room.apartment?.name ?? ''} ${room.roomNo}`,
            },
            {
              label: '租客',
              value:
                selectedTenant?.label ??
                `${review.tenantName} · ${review.tenantPhone}`,
            },
            {
              label: '租期',
              value: `${review.startDate} 至 ${review.endDate}`,
            },
            {
              label: '到期自动续租',
              value: review.autoRenew ? '开启' : '关闭',
            },
          ],
          [
            { label: '付款周期', value: cycle.label },
            {
              label: '折算月租',
              value: formatMoney(Number(review.rentAmount) / cycle.months),
            },
            {
              label: cycle.rent,
              value: formatMoney(Number(review.rentAmount)),
            },
            {
              label: '房租押金',
              value: formatMoney(
                review.roomDepositAmount
                  ? Number(review.roomDepositAmount)
                  : (Number(review.rentAmount) * 2) / cycle.months,
              ),
            },
            { label: '付款日', value: `每期 ${review.paymentDay} 日` },
            { label: '水费单价', value: `${review.waterUnitPrice} 元/吨` },
            { label: '电费单价', value: `${review.powerUnitPrice} 元/度` },
            {
              label: '合同内附加费',
              value:
                review.fees
                  ?.map((f) => `${f.name} ${formatMoney(Number(f.amount))}/期`)
                  .join('、') || '无',
            },
          ],
          [
            {
              label: '入住水表底数',
              value: `${review.initialWaterReading} 吨`,
            },
            {
              label: '入住电表底数',
              value: `${review.initialPowerReading} 度`,
            },
            { label: '备注', value: review.note?.trim() || '无' },
          ],
        ]
      : [];
  const submit = (values: LeaseForm) => {
    if (step !== leaseStepTitles.length - 1) return;
    if (
      !mutation.isPending &&
      availability.isSuccess &&
      !availability.isFetching &&
      !unavailable
    )
      mutation.mutate(values);
  };

  const continueToNextStep = async () => {
    try {
      const fields = leaseStepFields[step];
      await form.validateFields(
        step === 0 && !selectedTenant
          ? [...fields, 'tenantName', 'tenantPhone']
          : fields,
      );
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
      <p className={styles.roomName}>
        {room.apartment?.name} {room.roomNo}
      </p>
      <LeaseAgreementSteps step={step} />
      {unavailable && (
        <p className={layoutStyles.emptyHint}>
          {room.status === 'OCCUPIED'
            ? '该房间已出租。'
            : '该房间在所选租期内不可出租。'}{' '}
          <Button size="small" fill="outline" onClick={editTerm}>
            修改租期
          </Button>
          <Button size="small" fill="none" onClick={changeRoom}>
            更换房间
          </Button>
        </p>
      )}
      {availability.isError && (
        <p className={layoutStyles.emptyHint}>
          房间可用性加载失败。
          <Button
            size="small"
            fill="none"
            onClick={() => void availability.refetch()}
          >
            重试
          </Button>
        </p>
      )}
      <Form
        form={form}
        layout={desktop ? 'horizontal' : 'vertical'}
        style={{ '--prefix-width': 'clamp(4.5rem, 20vw, 7rem)' }}
        initialValues={{
          rentCycle: ['MONTHLY'],
          autoRenew: true,
          tenantName: contact?.name ?? '',
          tenantPhone: contact?.phone ?? '',
          rentAmount: room.targetRent ? String(room.targetRent) : '',
          roomDepositAmount: '',
          ...draft?.values,
          startDate: initialStartDate || draft?.values.startDate || today(),
          endDate: initialEndDate || draft?.values.endDate || '',
          paymentDay:
            draft?.values.paymentDay ??
            String(dayjs(initialStartDate || today()).date()),
          waterUnitPrice:
            (draft?.apartmentId === room.apartmentId ||
            draft?.waterPriceOverridden
              ? draft.values.waterUnitPrice
              : undefined) ??
            room.apartment?.defaultWaterUnitPrice?.toString() ??
            '',
          powerUnitPrice:
            (draft?.apartmentId === room.apartmentId ||
            draft?.powerPriceOverridden
              ? draft.values.powerUnitPrice
              : undefined) ??
            room.apartment?.defaultPowerUnitPrice?.toString() ??
            '',
          initialWaterReading:
            draft?.roomId === roomId ? draft.values.initialWaterReading : '',
          initialPowerReading:
            draft?.roomId === roomId ? draft.values.initialPowerReading : '',
        }}
        onFinish={submit}
        footer={
          <div className={styles.stepActions}>
            {step > 0 && (
              <Button
                size="middle"
                block
                fill="outline"
                disabled={mutation.isPending}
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
          {selectedTenant ? (
            <Form.Item label="租客" required>
              <div className={layoutStyles.personPickerField}>
                {tenantPicker || <span>{selectedTenant.label}</span>}
                <Button
                  size="small"
                  fill="none"
                  color="primary"
                  onClick={() => setSelectedTenant(undefined)}
                >
                  填写新租客
                </Button>
              </div>
            </Form.Item>
          ) : (
            <>
              <Form.Item
                name="tenantName"
                label="租客姓名"
                extra={desktop ? tenantPicker : undefined}
                description={!desktop && tenantPicker}
                rules={[
                  {
                    required: true,
                    whitespace: true,
                    message: '请输入租客姓名',
                  },
                ]}
              >
                <Input
                  className={fieldStyles.fieldInput}
                  aria-required="true"
                  placeholder="请输入姓名"
                  maxLength={50}
                />
              </Form.Item>
              <Form.Item
                name="tenantPhone"
                label="手机号"
                rules={[
                  { required: true, message: '请输入手机号' },
                  { pattern: /^1\d{10}$/, message: '请输入有效的手机号' },
                ]}
              >
                <Input
                  className={fieldStyles.fieldInput}
                  placeholder="请输入手机号"
                  inputMode="tel"
                  maxLength={11}
                />
              </Form.Item>
            </>
          )}
          <div ref={termFields} tabIndex={-1}>
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[{ required: true }]}
            >
              <DateField
                onChange={(value) => {
                  form.setFieldValue('paymentDay', String(dayjs(value).date()));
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
              description={
                <LeaseTermOptions
                  startDate={leaseStart}
                  endDate={leaseEnd}
                  onSelect={(endDate) => form.setFieldValue('endDate', endDate)}
                />
              }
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
          </div>
          <Form.Item
            name="autoRenew"
            label="自动续租"
            valuePropName="checked"
            description="开启后，到期且双方未提出退租时自动转入不定期。"
          >
            <Switch />
          </Form.Item>
        </div>
        <div hidden={step !== 1}>
          <Form.Item
            name="rentCycle"
            label="付款周期"
            rules={[{ required: true }]}
          >
            <PickerField title="付款周期" options={[...cycles]} />
          </Form.Item>
          <Form.Item
            name="rentAmount"
            label={cycle.rent}
            extra="元"
            rules={[amountRule(0.01), { required: true }]}
          >
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="roomDepositAmount"
            label="房租押金"
            extra="元"
            description="留空按 2 个月租金计算。钥匙押金请在签约后通过「发放钥匙」登记。"
            rules={[
              {
                pattern: /^\d+(\.\d{1,2})?$/,
                message: '请输入单笔房租押金金额，如 2000 或 2000.50',
              },
            ]}
          >
            <Input className={fieldStyles.fieldInput} inputMode="decimal" />
          </Form.Item>
          <Form.Item
            name="paymentDay"
            label="每期付款日"
            description="默认与起租日相同"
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
            name="waterUnitPrice"
            label="水费单价"
            extra="元/吨"
            description={
              room.apartment?.defaultWaterUnitPrice
                ? `公寓标准 ${room.apartment.defaultWaterUnitPrice} 元/吨，可按合同修改`
                : undefined
            }
            rules={[
              amountRule(0.01),
              { required: true, message: '请输入水费单价' },
            ]}
          >
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item
            name="powerUnitPrice"
            label="电费单价"
            extra="元/度"
            description={
              room.apartment?.defaultPowerUnitPrice
                ? `公寓标准 ${room.apartment.defaultPowerUnitPrice} 元/度，可按合同修改`
                : undefined
            }
            rules={[
              amountRule(0.01),
              { required: true, message: '请输入电费单价' },
            ]}
          >
            <Input
              className={fieldStyles.fieldInput}

              inputMode="decimal"
            />
          </Form.Item>
          {feesExpanded ? (
            <Form.Item
              name="fees"
              label="合同内附加费"
              rules={[{ validator: validateLeaseFees }]}
              validateTrigger="onBlur"
            >
              <LeaseFeeFields />
            </Form.Item>
          ) : (
            <Button
              type="button"
              size="small"
              fill="none"
              color="primary"
              onClick={() => {
                form.setFieldValue('fees', [{ name: '', amount: '' }]);
                setFeesExpanded(true);
              }}
            >
              添加合同内附加费
            </Button>
          )}
        </div>
        <div hidden={step !== 2}>
          <Form.Item
            name="initialWaterReading"
            label="入住当天水表底数"
            extra="吨"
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
            label="入住当天电表底数"
            extra="度"
            rules={[{ required: true, message: '请填写电表底数' }]}
          >
            <Input
              className={fieldStyles.fieldInput}
              type="number"
              inputMode="decimal"
            />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <TextArea
              rows={3}
              showCount
              className={fieldStyles.fieldTextarea}
              maxLength={200}
            />
          </Form.Item>
        </div>
        {reviewGroups.map((items, index) => (
          <section
            className={styles.reviewSection}
            key={leaseStepTitles[index]}
          >
            <header className={styles.reviewHeading}>
              <h2>{leaseStepTitles[index]}</h2>
              <Button
                type="button"
                size="small"
                fill="none"
                color="primary"
                disabled={mutation.isPending}
                onClick={() => setStep(index)}
                aria-label={`修改${leaseStepTitles[index]}`}
              >
                修改
              </Button>
            </header>
            <DescriptionList items={items} />
            {index === 0 && (
              <Button
                type="button"
                size="small"
                fill="none"
                color="primary"
                disabled={mutation.isPending}
                onClick={changeRoom}
              >
                更换房间
              </Button>
            )}
          </section>
        ))}
      </Form>
    </>
  );
}
