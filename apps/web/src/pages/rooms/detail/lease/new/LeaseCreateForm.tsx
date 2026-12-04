import dayjs from 'dayjs';
import {
  TextArea,
  Input,
  Button,
  Form,
  Selector,
  Switch,
  Toast,
  NavBar,
  type FormProps,
} from 'antd-mobile';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  leasesControllerCreate,
  useRoomsControllerListOptions,
  tenantsControllerCreate,
  getTenantsControllerListQueryKey,
  useTenantsControllerList,
  type Room,
  type Tenant,
} from '@rental-hub/api-client';
import { amountRule } from '../../../../../lib/amount-rule';
import usePageBack from '../../../../../hooks/usePageBack';
import DateField from '../../../../../components/DateField';
import EntityPicker from '../../../../../components/EntityPicker/EntityPicker';
import { formatMoney, getErrorMessage, today } from '../../../../../lib/format';
import { useAuth } from '../../../../../auth/AuthContext';
import { hasPermission } from '../../../../../lib/permissions';
import LeaseFeeFields from '../../../../leases/LeaseFeeFields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  type LeaseFeeFormValue,
} from '../../../../leases/lease-fees';
import LeaseCreateSection from './LeaseCreateSection';
import LeaseTermOptions from '../../../../leases/LeaseTermOptions';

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

function toTenantOption({
  id,
  name,
  phone,
}: Pick<Tenant, 'id' | 'name' | 'phone'>) {
  return {
    value: id,
    name,
    phone,
    label: [name || '待填姓名', phone || '待填手机号'].join(' · '),
  };
}

type TenantOption = ReturnType<typeof toTenantOption>;
type SigningState = {
  signingStartIndex?: number;
  restoreSigningDraft?: boolean;
  bookingContact?: {
    depositAmount?: number | null;
    id?: string;
    name?: string | null;
    phone?: string | null;
  };
  signingDraft?: {
    roomId: string;
    apartmentId: string;
    waterPriceOverridden: boolean;
    powerPriceOverridden: boolean;
    values: Partial<LeaseForm>;
    selectedTenant?: TenantOption | { value: string; label: string };
    expandedSections: string[];
  };
};

const sectionFields: Record<string, (keyof LeaseForm)[]> = {
  租客与租期: [
    'tenantName',
    'tenantPhone',
    'startDate',
    'endDate',
    'autoRenew',
  ],
  租金与押金: [
    'rentCycle',
    'paymentDay',
    'rentAmount',
    'roomDepositAmount',
    'waterUnitPrice',
    'powerUnitPrice',
    'fees',
  ],
  入住情况: ['initialWaterReading', 'initialPowerReading', 'note'],
};

function numericAmount(value?: string) {
  if (!value?.trim() || !Number.isFinite(Number(value))) return undefined;
  return Number(value);
}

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
  const location = useLocation();
  const state = location.state as SigningState | null;
  const contact = state?.bookingContact;
  const draft = state?.signingDraft;
  const restoreSigningDraft =
    state?.restoreSigningDraft && draft?.roomId === roomId;
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<LeaseForm>();
  const [expandedSections, setExpandedSections] = useState(
    draft?.expandedSections ?? ['租客与租期'],
  );
  const [selectedTenant, setSelectedTenant] = useState<
    TenantOption | undefined
  >(() => {
    const saved = draft?.selectedTenant;
    if (!saved) return undefined;
    if ('name' in saved) return saved;
    // 旧选房草稿只保存展示文字，姓名本身也可能包含分隔符。
    const separator = ' · ';
    const boundary = saved.label.lastIndexOf(separator);
    const name = saved.label.slice(0, boundary);
    const phone = saved.label.slice(boundary + separator.length);
    return toTenantOption({
      id: saved.value,
      name: name === 'null' ? null : name,
      phone: phone === 'null' ? null : phone,
    });
  });
  const review: Partial<LeaseForm> = Form.useWatch([], form) ?? {};
  const { startDate: leaseStart, endDate: leaseEnd } = review;
  const cycle =
    cycles.find(({ value }) => value === review.rentCycle?.[0]) ?? cycles[0];
  const availability = useRoomsControllerListOptions(
    {
      roomId,
      status: 'VACANT',
      bookingId: contact?.id,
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
        setSelectedTenant(toTenantOption(tenant));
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
      await openCreatedLease(lease.id);
    },
    onError: (error) => {
      void availability.refetch();
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
    },
  });
  const canSubmit =
    !mutation.isPending &&
    availability.isSuccess &&
    !availability.isFetching &&
    !unavailable;
  const options = (tenants.data?.data.items ?? []).map(toTenantOption);
  const rent = numericAmount(review.rentAmount);
  const monthlyRent = rent === undefined ? undefined : rent / cycle.months;
  const deposit = review.roomDepositAmount
    ? numericAmount(review.roomDepositAmount)
    : monthlyRent === undefined
      ? undefined
      : monthlyRent * 2;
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

  /** 签约成功后从发起页打开详情，清除选房、换房和填写合同的历史记录。 */
  async function openCreatedLease(id: string) {
    const entry = window.history.state as { idx?: number; key?: string } | null;
    if ((entry?.key ?? 'default') !== location.key) return;
    const currentIndex = entry?.idx;
    const start = state?.signingStartIndex;
    const detail = `/leases/${id}`;
    if (
      start === undefined ||
      currentIndex === undefined ||
      currentIndex <= start
    ) {
      await navigate(detail, { replace: true });
      return;
    }

    const origin = Math.max(0, start - 1);
    await new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
      void navigate(origin - currentIndex);
    });
    // 直接打开选房链接时没有发起页，用租约列表承接详情返回。
    if (start === 0) await navigate('/leases', { replace: true });
    await navigate(detail);
  }

  /** 把当前合同留在原历史记录，选房和浏览器返回均可恢复输入。 */
  function changeRoom() {
    const values = form.getFieldsValue(true) as Partial<LeaseForm>;
    const nextState: SigningState = {
      signingStartIndex:
        state?.signingStartIndex ??
        (window.history.state as { idx?: number } | null)?.idx,
      bookingContact: contact,
      signingDraft: {
        roomId,
        apartmentId: room.apartmentId,
        selectedTenant,
        expandedSections,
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
      {
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      },
      { replace: true, state: { ...nextState, restoreSigningDraft: true } },
    );
    void navigate(
      { pathname: '/rooms', search: search.toString() },
      { state: nextState },
    );
  }

  function toggleSection(title: string) {
    setExpandedSections((open) =>
      open.includes(title)
        ? open.filter((section) => section !== title)
        : [...open, title],
    );
  }

  function revealSections(titles: string[]) {
    setExpandedSections((open) => [...new Set([...open, ...titles])]);
    requestAnimationFrame(() => document.getElementById(titles[0])?.focus());
  }

  const showInvalidSections: NonNullable<FormProps['onFinishFailed']> = ({
    errorFields,
  }) => {
    const invalid = new Set(errorFields.map(({ name }) => name[0]));
    const titles = Object.keys(sectionFields).filter((title) =>
      sectionFields[title].some((name) => invalid.has(name)),
    );
    if (titles.length) revealSections(titles);
  };

  function submit(values: LeaseForm) {
    if (canSubmit) mutation.mutate(values);
  }

  return (
    <>
      <header className="page-header">
        <NavBar
          className="[--height:var(--page-header-nav-height)]"
          onBack={() => goBack(`/rooms/${roomId}`)}
        >
          <h1>创建租约</h1>
        </NavBar>
      </header>
      <div className="flex items-center justify-between gap-3 font-semibold [overflow-wrap:anywhere]">
        <span>
          {room.apartment?.name} {room.roomNo}
        </span>
        {contact?.depositAmount ? (
          <span>定金 {formatMoney(contact.depositAmount)} 将转为租约付款</span>
        ) : (
          <Button size="small" fill="none" color="primary" onClick={changeRoom}>
            更换房间
          </Button>
        )}
      </div>
      {unavailable && (
        <p className="text-muted text-ui-secondary leading-ui-body">
          {room.status === 'OCCUPIED'
            ? '该房间已出租。'
            : '该房间在所选租期内不可出租。'}{' '}
          <Button
            size="small"
            fill="outline"
            onClick={() => revealSections(['租客与租期'])}
          >
            修改租期
          </Button>
        </p>
      )}
      {availability.isError && (
        <p className="text-muted text-ui-secondary leading-ui-body">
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
        layout="vertical"
        style={{ '--border-inner': 'none', '--border-bottom': 'none' }}
        initialValues={{
          rentCycle: ['MONTHLY'],
          autoRenew: true,
          tenantName: contact?.name ?? '',
          tenantPhone: contact?.phone ?? '',
          rentAmount: room.targetRent ? String(room.targetRent) : '',
          roomDepositAmount: '',
          ...draft?.values,
          startDate: restoreSigningDraft
            ? draft.values.startDate || today()
            : initialStartDate || draft?.values.startDate || today(),
          endDate: restoreSigningDraft
            ? draft.values.endDate || ''
            : initialEndDate || draft?.values.endDate || '',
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
        onFinishFailed={showInvalidSections}
        footer={
          <Button
            size="middle"
            block
            color="primary"
            type="button"
            onClick={() => form.submit()}
            loading={mutation.isPending}
            disabled={!canSubmit}
          >
            确认签约
          </Button>
        }
      >
        <div className="grid gap-3 pt-0.25 bg-page">
          <LeaseCreateSection
            title="租客与租期"
            expanded={expandedSections.includes('租客与租期')}
            onToggle={() => toggleSection('租客与租期')}
            summary={[
              [
                '租客姓名',
                (selectedTenant
                  ? selectedTenant.name
                  : review.tenantName?.trim()) || '待填',
              ],
              [
                '租客手机号',
                (selectedTenant ? selectedTenant.phone : review.tenantPhone) ||
                  '待填',
              ],
              ['租期', (leaseStart || '待选') + ' 至 ' + (leaseEnd || '待选')],
              ['到期自动续租', review.autoRenew ? '开启' : '关闭'],
            ]}
          >
            {selectedTenant ? (
              <Form.Item className="col-span-full" label="租客" required>
                <div className="flex items-center gap-2 [&>:first-child]:flex-1">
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
                  rules={[
                    {
                      required: true,
                      whitespace: true,
                      message: '请输入租客姓名',
                    },
                  ]}
                >
                  <Input
                    className="field-input"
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
                    className="field-input"
                    placeholder="请输入手机号"
                    inputMode="tel"
                    maxLength={11}
                  />
                </Form.Item>
                {tenantPicker && (
                  <div className="col-span-full">{tenantPicker}</div>
                )}
              </>
            )}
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
            <div className="col-span-full">
              <LeaseTermOptions
                startDate={leaseStart}
                endDate={leaseEnd}
                onSelect={(endDate) => form.setFieldValue('endDate', endDate)}
              />
            </div>
            <Form.Item
              className="col-span-full"
              name="autoRenew"
              label="自动续租"
              valuePropName="checked"
              description="开启后，到期且双方未提出退租时自动转入不定期。"
            >
              <Switch />
            </Form.Item>
          </LeaseCreateSection>
          <LeaseCreateSection
            title="租金与押金"
            expanded={expandedSections.includes('租金与押金')}
            onToggle={() => toggleSection('租金与押金')}
            summary={[
              ['付款周期', cycle.label],
              [
                '每期付款日',
                review.paymentDay
                  ? '每期 ' + review.paymentDay + ' 日'
                  : '待填',
              ],
              [cycle.rent, formatMoney(rent)],
              ['折算月租', formatMoney(monthlyRent)],
              ['房租押金', formatMoney(deposit)],
              [
                '水费单价',
                review.waterUnitPrice
                  ? review.waterUnitPrice + ' 元/吨'
                  : '待填',
              ],
              [
                '电费单价',
                review.powerUnitPrice
                  ? review.powerUnitPrice + ' 元/度'
                  : '待填',
              ],
              [
                '合同内附加费',
                review.fees
                  ?.map(
                    (fee) =>
                      (fee.name || '待选类型') +
                      ' ' +
                      formatMoney(numericAmount(fee.amount)) +
                      '/期',
                  )
                  .join('、') || '无',
              ],
            ]}
          >
            <Form.Item
              className="col-span-full"
              name="rentCycle"
              getValueFromEvent={(next: LeaseForm['rentCycle']) =>
                next.length ? next : [cycle.value]
              }
              label="付款周期"
              rules={[{ required: true }]}
            >
              <Selector
                className="field-selector"
                options={[...cycles]}
                columns={3}
                showCheckMark={false}
              />
            </Form.Item>
            <Form.Item
              name="rentAmount"
              label={cycle.rent + '（元）'}
              rules={[amountRule(0.01), { required: true }]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <Form.Item
              name="paymentDay"
              label="每期付款日"
              description="默认与起租日相同"
              rules={[{ required: true, message: '请输入每期付款日' }]}
            >
              <Input
                className="field-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={31}
              />
            </Form.Item>
            <Form.Item
              className="col-span-full"
              name="roomDepositAmount"
              label="房租押金（元）"
              description="留空按 2 个月租金计算。钥匙押金请在签约后通过「发放钥匙」登记。"
              rules={[
                {
                  pattern: /^\d+(\.\d{1,2})?$/,
                  message: '请输入单笔房租押金金额，如 2000 或 2000.50',
                },
              ]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <Form.Item
              name="waterUnitPrice"
              label="水费单价（元/吨）"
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
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <Form.Item
              name="powerUnitPrice"
              label="电费单价（元/度）"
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
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <Form.Item
              className="col-span-full"
              name="fees"
              label="合同内附加费"
              rules={[{ validator: validateLeaseFees }]}
              validateTrigger="onBlur"
            >
              <LeaseFeeFields showEmptyRow />
            </Form.Item>
          </LeaseCreateSection>
          <LeaseCreateSection
            title="入住情况"
            expanded={expandedSections.includes('入住情况')}
            onToggle={() => toggleSection('入住情况')}
            summary={[
              [
                '入住水表底数',
                review.initialWaterReading
                  ? review.initialWaterReading + ' 吨'
                  : '待填',
              ],
              [
                '入住电表底数',
                review.initialPowerReading
                  ? review.initialPowerReading + ' 度'
                  : '待填',
              ],
              ['备注', review.note?.trim() || '无'],
            ]}
          >
            <Form.Item
              name="initialWaterReading"
              label="入住当天水表底数（吨）"
              rules={[{ required: true, message: '请填写水表底数' }]}
            >
              <Input
                className="field-input"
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
                className="field-input"
                type="number"
                inputMode="decimal"
              />
            </Form.Item>
            <Form.Item className="col-span-full" name="note" label="备注">
              <TextArea
                rows={3}
                showCount
                className="field-textarea"
                maxLength={200}
              />
            </Form.Item>
          </LeaseCreateSection>
        </div>
      </Form>
    </>
  );
}
