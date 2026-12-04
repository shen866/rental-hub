import { Button, Form, Input, ProgressBar, Toast } from 'antd-mobile';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { type ReactNode, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  roomsControllerListOptions,
  getRoomsControllerListOptionsQueryKey,
  leaseTransferControllerTransfer,
  getLeaseTransferControllerPreviewUrl,
  leaseTransferControllerPreview,
  useLeaseChargesControllerSummary,
  useRoomsControllerListOptions,
  type LeaseDetailResponseDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import useCardList from '../../../hooks/useCardList';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { amountRule } from '../../../lib/amount-rule';
import DateField from '../../../components/DateField';
import RoomPicker from '../../rooms/RoomPicker';
import { businessToday, getErrorMessage } from '../../../lib/format';
import CheckoutInspectionFeeFields from '../../checkouts/settlement/CheckoutInspectionFeeFields';
import CheckoutKeyCountField from '../../checkouts/settlement/CheckoutKeyCountField';
import LeaseTransferUtilities from './LeaseTransferUtilities';
import LeaseTransferReview from './LeaseTransferReview';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from '../../checkouts/settlement/checkout-settlement';
import TransferLeaseAgreementFields from './TransferLeaseAgreementFields';
import {
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../lease-fees';

export interface TransferFormValues extends CheckoutSettlementFormValues {
  targetRoomId: string[];
  autoRenew: boolean;
  initialWaterReading?: string;
  initialPowerReading?: string;
  newEndDate: string;
  paymentDay: string;
  rentCycle: LeaseDetailResponseDto['rentCycle'][];
  handoverDate: string;
  transferFeeAmount?: string;
  rentAmount: string;
  roomDepositAmount: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  fees?: LeaseFeeFormValue[];
}

const steps = ['选择房间', '旧房结算', '新房租约', '确认收退'];

/** 各步只挂载本步字段；通过校验后保留表单值，最终一次提交换房。 */
export default function LeaseTransferForm({
  lease,
  sourceField,
}: {
  lease: LeaseDetailResponseDto;
  sourceField: ReactNode;
}) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const draft = location.state as {
    leaseId?: string;
    transferForm?: TransferFormValues & { terminateDate?: string };
  } | null;
  const resume = draft?.leaseId === lease.id ? draft.transferForm : undefined;
  const [form] = Form.useForm<TransferFormValues>();
  const [step, setStep] = useState(resume ? steps.length - 1 : 0);
  const finalStep = step === steps.length - 1;
  const [targetKeyword, setTargetKeyword] = useState('');
  const selectedRoomId = Form.useWatch('targetRoomId', {
    form,
    preserve: true,
  })?.[0];
  const heading = useRef<HTMLHeadingElement>(null);
  const transferDate = Form.useWatch('handoverDate', { form, preserve: true });
  const newEndDate = Form.useWatch('newEndDate', { form, preserve: true });
  const water = Form.useWatch('finalWaterReading', { form, preserve: true });
  const power = Form.useWatch('finalPowerReading', { form, preserve: true });
  const earliestHandover = dayjs(lease.startDate)
    .add(1, 'day')
    .format('YYYY-MM-DD');
  const today = businessToday();
  const initialTransferDate =
    resume?.handoverDate ??
    (resume?.terminateDate
      ? dayjs(resume.terminateDate).add(1, 'day').format('YYYY-MM-DD')
      : today < earliestHandover
        ? earliestHandover
        : today);
  const newStartDate = transferDate || initialTransferDate;
  const oldEndDate = dayjs(newStartDate)
    .subtract(1, 'day')
    .format('YYYY-MM-DD');
  const rooms = useCardList(
    roomsControllerListOptions,
    getRoomsControllerListOptionsQueryKey,
    {
      status: 'VACANT',
      keyword: targetKeyword || undefined,
      pageSize: 50,
      availableFrom: newStartDate,
    },
    { query: { enabled: step === 0 } },
  );
  const availability = useRoomsControllerListOptions(
    {
      status: 'VACANT',
      roomId: selectedRoomId,
      pageSize: 1,
      availableFrom: newStartDate,
      availableTo:
        step !== 0 && newEndDate && newEndDate > newStartDate
          ? newEndDate
          : newStartDate,
    },
    { query: { enabled: !!selectedRoomId } },
  );
  const keys = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: step === 1 },
  });
  const values = form.getFieldsValue(true) as Partial<TransferFormValues>;
  const previewInput = {
    terminateDate: oldEndDate,
    finalWaterReading: Number(values.finalWaterReading),
    finalPowerReading: Number(values.finalPowerReading),
    transferFeeAmount: Number(values.transferFeeAmount || 0),
    damageDeduction: Number(values.damageDeduction || 0),
    roomDepositAmount: Number(values.roomDepositAmount ?? lease.depositAmount),
    extraFees: values.extraFees?.map((fee) => ({
      ...fee,
      amount: Number(fee.amount),
    })),
    keyRefundAmount: Number(values.keyRefundAmount || 0),
  };
  const quote = useQuery({
    queryKey: [getLeaseTransferControllerPreviewUrl(lease.id), previewInput],
    queryFn: ({ signal }) =>
      leaseTransferControllerPreview(lease.id, previewInput, { signal }),
    enabled:
      finalStep &&
      !!values.finalWaterReading?.trim() &&
      !!values.finalPowerReading?.trim(),
    staleTime: 0,
    retry: false,
  });
  const net = quote.data?.data.netAmount;
  const permissionHint =
    net != null && net > 0 && !hasPermission(user, 'payment:collect')
      ? '请由有收款权限的经办人办理补收'
      : net != null && net < 0 && !hasPermission(user, 'payment:refund')
        ? '请由有退款权限的经办人办理退付'
        : '';
  const mutation = useMutation({
    mutationFn: (data: TransferLeaseDto) =>
      leaseTransferControllerTransfer(lease.id, data),
    onSuccess: async ({ data }) => {
      Toast.show({
        icon: 'success',
        content:
          newStartDate > businessToday()
            ? `换房已办理，${newStartDate} 交接`
            : '换房完成',
      });
      void navigate(`/leases/${data.renewal.leaseId}`, { replace: true });
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      void quote.refetch();
    },
  });
  const targetRooms = (rooms.data?.data.items ?? []).filter(
    (room) => room.id !== lease.roomId,
  );
  const utilityInputs = {
    leaseId: lease.id,
    terminateDate: oldEndDate,
    water,
    power,
  };
  const priorRoom = [lease.room?.apartment?.name, lease.room?.roomNo]
    .filter(Boolean)
    .join(' ');
  const selectedRoom = availability.data?.data.items.find(
    (room) => room.id === selectedRoomId,
  );
  const targetRoom = selectedRoom
    ? {
        value: selectedRoom.id,
        label: [selectedRoom.apartmentName, selectedRoom.roomNo]
          .filter(Boolean)
          .join(' '),
      }
    : undefined;
  const canContinue =
    (!finalStep ||
      (quote.isSuccess &&
        !quote.isFetching &&
        net != null &&
        !permissionHint)) &&
    (step !== 1 || keys.isSuccess) &&
    (step !== 2 || (availability.isSuccess && !availability.isFetching));

  function changeStep(next: number) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  /** 补收时留存本页输入，交给收款页在同一事务内完成换房。 */
  function handleFinish() {
    if (mutation.isPending || !canContinue) return;
    if (!finalStep) {
      if (step === 2 && !targetRoom) {
        Toast.show('目标房间在新租期内不可用，请重新选择');
        changeStep(0);
        return;
      }
      changeStep(step + 1);
      return;
    }
    const fields = form.getFieldsValue(true) as TransferFormValues;
    const settlement = toCheckoutSettlementDto(fields);
    const { finalWaterReading, finalPowerReading } = settlement;
    if (finalWaterReading == null || finalPowerReading == null) {
      Toast.show('请补齐原房水表和电表终读数');
      changeStep(1);
      return;
    }
    if (
      !fields.initialWaterReading?.trim() ||
      !fields.initialPowerReading?.trim()
    ) {
      Toast.show('请补齐新房水表和电表起始读数');
      changeStep(2);
      return;
    }
    const data = {
      ...settlement,
      expectedNetAmount: net,
      autoRenew: fields.autoRenew ?? lease.autoRenew,
      initialWaterReading: Number(fields.initialWaterReading),
      initialPowerReading: Number(fields.initialPowerReading),
      finalWaterReading,
      finalPowerReading,
      targetRoomId: fields.targetRoomId[0],
      newEndDate: fields.newEndDate,
      terminateDate: oldEndDate,
      transferFeeAmount: fields.transferFeeAmount?.trim()
        ? Number(fields.transferFeeAmount)
        : undefined,
      rentCycle: fields.rentCycle?.[0] ?? lease.rentCycle,
      rentAmount: Number(fields.rentAmount),
      fees: toLeaseFeeInputs(fields.fees),
      paymentDay: Number(fields.paymentDay ?? lease.paymentDay),
      waterUnitPrice: Number(fields.waterUnitPrice ?? lease.waterUnitPrice),
      powerUnitPrice: Number(fields.powerUnitPrice ?? lease.powerUnitPrice),
      roomDepositAmount: Number(
        fields.roomDepositAmount ?? lease.depositAmount,
      ),
    };
    if (net != null && net > 0) {
      void navigate(
        { pathname: location.pathname, search: location.search },
        {
          replace: true,
          state: { leaseId: lease.id, transferForm: fields },
        },
      );
      void navigate(`/leases/${lease.id}/collect?purpose=transfer`, {
        state: { leaseId: lease.id, kind: 'transfer', data },
      });
      return;
    }
    mutation.mutate(data);
  }

  return (
    <section className="w-full max-w-205 border border-solid border-line mx-auto bg-surface rounded-ui-card shadow-ui-card">
      <header className="grid gap-3 py-5 px-4 [border-bottom:1px_solid_var(--line)] [&_p]:text-muted [&_p]:text-ui-meta">
        <p>
          {lease.tenant?.name ?? '租客'} ·{' '}
          {step === 2 ? (targetRoom?.label ?? '新房间') : priorRoom || '原房间'}
        </p>
        <div
          className="[&_span]:text-muted [&_span]:text-ui-meta flex items-baseline justify-between gap-2
          [&_h2]:[scroll-margin-top:calc(var(--page-header-nav-height)_+_var(--space-32))]"
        >
          <h2 ref={heading} tabIndex={-1}>
            {steps[step]}
          </h2>
          <span aria-label={`第 ${step + 1} 步，共 4 步`}>{step + 1} / 4</span>
        </div>
        <ProgressBar percent={((step + 1) / 4) * 100} />
      </header>
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          ...createCheckoutSettlementInitialValues(),
          autoRenew: lease.autoRenew,
          handoverDate: initialTransferDate,
          newEndDate: (lease.endDate ?? '').slice(0, 10),
          rentAmount: String(lease.rentAmount),
          rentCycle: [lease.rentCycle],
          paymentDay: String(lease.paymentDay),
          roomDepositAmount: String(lease.depositAmount),
          waterUnitPrice: String(lease.waterUnitPrice),
          powerUnitPrice: String(lease.powerUnitPrice),
          fees: toLeaseFeeFormValues(lease.fees),
          ...resume,
        }}
        onValuesChange={(changes: Partial<TransferFormValues>) => {
          if ('handoverDate' in changes) form.setFieldValue('targetRoomId', []);
          if ('targetRoomId' in changes || 'handoverDate' in changes)
            form.setFieldsValue({
              initialWaterReading: '',
              initialPowerReading: '',
            });
        }}
        onFinish={handleFinish}
        footer={
          <div className="grid grid-flow-col auto-cols-fr gap-2">
            {step > 0 && (
              <Button
                block
                size="middle"
                type="button"
                fill="outline"
                disabled={mutation.isPending}
                onClick={() => changeStep(step - 1)}
              >
                上一步
              </Button>
            )}
            <Button
              block
              size="middle"
              type="submit"
              color="primary"
              disabled={!canContinue || mutation.isPending}
              loading={mutation.isPending}
            >
              {finalStep
                ? net != null && net > 0
                  ? '前往收款'
                  : '确认换房并结算'
                : `下一步 · ${steps[step + 1]}`}
            </Button>
          </div>
        }
      >
        {step === 0 && (
          <>
            {sourceField}
            <Form.Item
              name="handoverDate"
              label="换房交接日"
              description={`旧房租期截至 ${oldEndDate}，交接日当天退旧房、入住新房。`}
              rules={[{ required: true }]}
            >
              <DateField minDate={earliestHandover} />
            </Form.Item>
            <Form.Item
              name="targetRoomId"
              label="新房间"
              rules={[
                {
                  required: true,
                  type: 'array',
                  min: 1,
                  message: '请选择空置房间',
                },
                {
                  validator: (_, ids?: string[]) =>
                    !ids?.length ||
                    targetRoom?.value === ids[0] ||
                    targetRooms.some((room) => room.id === ids[0])
                      ? Promise.resolve()
                      : Promise.reject(
                          new Error('请重新选择该租期内的空置房间'),
                        ),
                },
              ]}
            >
              <RoomPicker
                title="选择空置房间"
                onSearch={setTargetKeyword}
                selectedOption={targetRoom}
                listFooter={
                  rooms.hasNextPage && (
                    <Button
                      type="button"
                      size="small"
                      fill="none"
                      loading={rooms.isFetchingNextPage}
                      onClick={() => void rooms.fetchNextPage()}
                    >
                      加载更多
                    </Button>
                  )
                }
                placeholder="选择新租期内的空房"
                rooms={targetRooms}
                loading={rooms.isLoading}
                error={rooms.error}
                onRetry={() => void rooms.refetch()}
              />
            </Form.Item>
          </>
        )}
        {step === 1 && (
          <div className="@container [--padding-left:0px] [--padding-right:0px] [--border-inner:none] px-4">
            <section
              className="pbs-4 pbe-2 [&+&]:[border-top:1px_solid_var(--line)] [&_h3]:m-0"
              aria-label="水电结算"
            >
              <h3>水电结算</h3>
              <LeaseTransferUtilities {...utilityInputs} />
            </section>
            {keys.data &&
              (keys.data.data.keyHolding !== 0 ||
                keys.data.data.keyDepositBalance > 0) && (
                <section
                  className="pbs-4 pbe-2 [&+&]:[border-top:1px_solid_var(--line)] [&_h3]:m-0"
                  aria-label="钥匙退还"
                >
                  <h3>钥匙退还</h3>
                  <div
                    className="grid grid-cols-2 gap-y-0 gap-x-4 [align-items:start] [&>*]:min-w-0
                    [&>*]:[overflow-wrap:anywhere] [@container(max-width:17rem)]:grid-cols-1"
                  >
                    <CheckoutKeyCountField leaseId={lease.id} />
                  </div>
                </section>
              )}
            {keys.isError && (
              <Button
                size="small"
                fill="none"
                onClick={() => void keys.refetch()}
              >
                重新加载钥匙记录
              </Button>
            )}
            <section
              className="pbs-4 pbe-2 [&+&]:[border-top:1px_solid_var(--line)] [&_h3]:m-0"
              aria-label="退房费用与验收"
            >
              <h3>退房费用与验收</h3>
              <div
                className="grid grid-cols-2 gap-y-0 gap-x-4 [align-items:start] [&>*]:min-w-0
                [&>*]:[overflow-wrap:anywhere] [@container(max-width:17rem)]:grid-cols-1"
              >
                <Form.Item
                  name="transferFeeAmount"
                  label="协商换房费（元）"
                  rules={[amountRule()]}
                >
                  <Input className="field-input" inputMode="decimal" />
                </Form.Item>
                <CheckoutInspectionFeeFields fullWidthClassName="col-span-full" />
              </div>
            </section>
          </div>
        )}
        {step === 2 && (
          <>
            {availability.isError && (
              <p className="py-2 px-4 text-muted text-ui-meta" role="alert">
                新房租期可用性查询失败{' '}
                <Button
                  type="button"
                  size="small"
                  onClick={() => void availability.refetch()}
                >
                  重试
                </Button>
              </p>
            )}
            <TransferLeaseAgreementFields
              tenantName={lease.tenant?.name ?? '—'}
              newStartDate={newStartDate}
              endDate={newEndDate}
              onEndDateChange={(date) => form.setFieldValue('newEndDate', date)}
            />
          </>
        )}
        {finalStep && (
          <>
            <LeaseTransferReview
              quote={quote.isSuccess ? quote.data.data : undefined}
              quoteFailed={quote.isError}
              permissionHint={permissionHint}
              values={values}
              oldEndDate={oldEndDate}
              priorRoom={priorRoom}
              targetRoom={targetRoom?.label}
              newStartDate={newStartDate}
              leaseId={lease.id}
            />
            {quote.isError && (
              <div className="py-2 px-4 text-muted text-ui-meta" role="alert">
                {getErrorMessage(quote.error)}{' '}
                <Button
                  type="button"
                  size="small"
                  onClick={() => void quote.refetch()}
                >
                  重新计算
                </Button>
              </div>
            )}
          </>
        )}
      </Form>
    </section>
  );
}
