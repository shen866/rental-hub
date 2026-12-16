import { useAuth } from '../../../../../auth/AuthContext';
import {
  leaseEndDate,
  leaseTermMonths,
  termRule,
} from '../../../../leases/lease-term';
import DetailPageLayout from '../../../../../components/DetailPageLayout/DetailPageLayout';
import dayjs from 'dayjs';
import {
  TextArea,
  Input,
  Button,
  Switch,
  Toast,
  type FormProps,
} from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { useBusinessNavigate } from '../../../../../lib/businessRoutes';
import {
  leasesControllerCreate,
  useRoomsControllerListOptions,
  type Room,
} from '@rental-hub/api-client';
import Form from '../../../../../components/Form';
import { amountRule } from '../../../../../lib/amount-rule';
import usePageBack from '../../../../../hooks/usePageBack';
import DateField from '../../../../../components/DateField';
import { formatMoney, getErrorMessage, today } from '../../../../../lib/format';
import LeaseFeeFields from '../../../../leases/LeaseFeeFields';
import {
  validateLeaseFees,
  toLeaseFeeInputs,
  type LeaseFeeFormValue,
} from '../../../../leases/lease-fees';
import LeaseTermOptions from '../../../../leases/LeaseTermOptions';

interface LeaseForm {
  tenantName: string;
  tenantPhone: string;
  startDate: string;
  termMonths: string;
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
  };
};

function defaultRoomDeposit(rent: string) {
  const amount = Number(rent);
  if (
    !/^\d+(\.\d{1,2})?$/.test(rent) ||
    !Number.isFinite(amount) ||
    amount <= 0
  )
    return '';
  return String((Math.round(amount * 100) * 2) / 100);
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
  const { apartment } = useAuth();
  const roomId = room.id;
  const location = useLocation();
  const state = location.state as SigningState | null;
  const contact = state?.bookingContact;
  const draft = state?.signingDraft;
  const initialRent =
    draft?.values.rentAmount ?? room.targetRent?.toString() ?? '';
  const restoreSigningDraft =
    state?.restoreSigningDraft && draft?.roomId === roomId;
  const navigate = useBusinessNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<LeaseForm>();
  const rent = Form.useWatch<string>('rentAmount', form);
  const deposit = Form.useWatch<string>('roomDepositAmount', form);
  const leaseStart = Form.useWatch<string>('startDate', form);
  const termMonths = Form.useWatch<string>('termMonths', form);
  const leaseEnd = leaseEndDate(leaseStart, termMonths);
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

  const mutation = useMutation({
    mutationFn: (values: LeaseForm) => {
      return leasesControllerCreate({
        bookingId: contact?.id,
        roomId,
        tenant: { name: values.tenantName.trim(), phone: values.tenantPhone },
        startDate: values.startDate,
        endDate: leaseEndDate(values.startDate, values.termMonths),
        rentCycle: 'MONTHLY',
        paymentDay: Number(values.paymentDay),
        rentAmount: Number(values.rentAmount),
        waterUnitPrice: Number(values.waterUnitPrice),
        powerUnitPrice: Number(values.powerUnitPrice),
        roomDepositAmount: Number(values.roomDepositAmount),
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

  const showFirstError: NonNullable<FormProps['onFinishFailed']> = ({
    errorFields,
  }) => {
    const field = errorFields[0]?.name[0];
    if (typeof field === 'string') {
      document
        .querySelector(`label[for="${CSS.escape(field)}"]`)
        ?.scrollIntoView({ block: 'center' });
    }
  };

  function submit(values: LeaseForm) {
    if (canSubmit) mutation.mutate(values);
  }

  return (
    <DetailPageLayout
      desktopDrawer
      title="创建租约"
      back={() => goBack(`/rooms/${roomId}`)}
    >
      <div className="flex items-center justify-between gap-3 font-semibold [overflow-wrap:anywhere]">
        <span>
          {
            <>
              <strong>签约房间 · {room.roomNo}</strong>
              <span className="block text-ui-meta font-normal text-muted">
                {apartment.address}
              </span>
            </>
          }
        </span>
        {contact?.depositAmount ? (
          <span>定金 {formatMoney(contact.depositAmount)} 将转为租约付款</span>
        ) : (
          <Button
            className="brand-foreground shrink-0"
            size="small"
            fill="none"
            color="primary"
            onClick={changeRoom}
          >
            更换房间
          </Button>
        )}
      </div>
      {unavailable && (
        <p className="supporting-text">
          {room.status === 'OCCUPIED'
            ? '该房间已出租。'
            : '该房间在所选租期内不可出租，请调整表单中的租期。'}
        </p>
      )}
      {availability.isError && (
        <p className="supporting-text">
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
        initialValues={{
          autoRenew: true,
          tenantName: contact?.name ?? '',
          tenantPhone: contact?.phone ?? '',
          ...draft?.values,
          rentAmount: initialRent,
          roomDepositAmount:
            draft?.values.roomDepositAmount || defaultRoomDeposit(initialRent),
          startDate: restoreSigningDraft
            ? draft.values.startDate || today()
            : initialStartDate || draft?.values.startDate || today(),
          termMonths: restoreSigningDraft
            ? draft.values.termMonths
            : (leaseTermMonths(initialStartDate, initialEndDate) ??
              draft?.values.termMonths),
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
        onFinishFailed={showFirstError}
        footer={
          <Form.Submit
            size="middle"
            block
            color="primary"

            loading={mutation.isPending}
            disabled={!canSubmit}
          >
            确认签约
          </Form.Submit>
        }
      >
        <div className="card-frame bg-surface">
          <Form.Section
            title="租客与租期"
            note="先确认起租日和租期，再核对到期日。"
            columns={2}
          >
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
            <Form.Item
              name="startDate"
              label="起租日期"
              rules={[{ required: true }]}
            >
              <DateField
                onChange={(value) => {
                  form.setFieldValue('paymentDay', String(dayjs(value).date()));
                }}
              />
            </Form.Item>
            <Form.Item
              name="autoRenew"
              label="到期转不定期"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              className="col-span-full"
              name="termMonths"
              label="租期（月）"
              rules={[{ required: true }, termRule(leaseStart)]}
            >
              <LeaseTermOptions startDate={leaseStart} />
            </Form.Item>
          </Form.Section>
          <Form.Section title="租金与押金" columns={2}>
            <Form.Item
              name="rentAmount"
              label="每月租金（元）"
              rules={[amountRule(0.01), { required: true }]}
            >
              <Input
                className="field-input"
                inputMode="decimal"
                onChange={(rent) =>
                  form.setFieldValue(
                    'roomDepositAmount',
                    defaultRoomDeposit(rent),
                  )
                }
              />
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
              rules={[
                { required: true, message: '请输入房租押金' },
                amountRule(),
              ]}
            >
              <Input className="field-input" inputMode="decimal" />
            </Form.Item>
            <Form.Item
              name="waterUnitPrice"
              label="水费单价（元/吨）"
              description={
                room.apartment?.defaultWaterUnitPrice
                  ? `公寓标准 ${room.apartment.defaultWaterUnitPrice} 元/吨`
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
                  ? `公寓标准 ${room.apartment.defaultPowerUnitPrice} 元/度`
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
          </Form.Section>
          <Form.Section title="入住情况" columns={2}>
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
          </Form.Section>
          <section className="review-summary mx-4 mb-4" aria-label="签约核对">
            <strong className="basis-full">{room.roomNo} · 签约核对</strong>
            <span>
              月租{' '}
              {rent && Number.isFinite(Number(rent))
                ? formatMoney(Number(rent))
                : '待填写'}
            </span>
            <span>
              房租押金{' '}
              {deposit && Number.isFinite(Number(deposit))
                ? formatMoney(Number(deposit))
                : '待填写'}
            </span>
            <span className="basis-full">
              另请核对附加费、水电单价和入住读数。
            </span>
          </section>
        </div>
      </Form>
    </DetailPageLayout>
  );
}
