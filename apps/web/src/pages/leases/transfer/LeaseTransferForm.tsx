import { Button, Input, ProgressBar, Toast } from 'antd-mobile';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import {
  leaseTransferControllerTransfer,
  getLeaseTransferControllerPreviewUrl,
  leaseTransferControllerPreview,
  useLeaseChargesControllerSummary,
  useRoomsControllerListOptions,
  type LeaseDetailResponseDto,
  type TransferLeaseDto,
} from '@rental-hub/api-client';
import Form from '../../../components/Form';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import { amountRule } from '../../../lib/amount-rule';
import { getErrorMessage } from '../../../lib/format';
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
  monthlyAmount,
  toLeaseFeeInputs,
  toLeaseFeeFormValues,
  type LeaseFeeFormValue,
} from '../lease-fees';
import styles from './LeaseTransfer.module.css';

export interface TransferFormValues extends CheckoutSettlementFormValues {
  autoRenew: boolean;
  initialWaterReading?: string;
  initialPowerReading?: string;
  endDate: string;
  openEnded: boolean;
  collectFirst: boolean;
  paymentDay: string;
  transferFeeAmount?: string;
  rentAmount: string;
  roomDepositAmount: string;
  waterUnitPrice: string;
  powerUnitPrice: string;
  fees?: LeaseFeeFormValue[];
}

const steps = ['旧房结算', '新房租约', '确认收退'];

/** 各步只挂载本步字段；通过校验后保留表单值，最终一次提交换房。 */
export default function LeaseTransferForm({
  lease,
  newStartDate,
  selectedRoomId,
}: {
  lease: LeaseDetailResponseDto;
  newStartDate: string;
  selectedRoomId: string;
}) {
  const { user, apartment } = useAuth();
  const location = useLocation();
  const navigate = useBusinessNavigate();
  const queryClient = useQueryClient();
  const draft = location.state as {
    leaseId?: string;
    handoverDate?: string;
    targetRoomId?: string;
    transferForm?: TransferFormValues;
  } | null;
  const resume =
    draft?.leaseId === lease.id &&
    draft.handoverDate === newStartDate &&
    draft.targetRoomId === selectedRoomId
      ? draft.transferForm
      : undefined;
  const [form] = Form.useForm<TransferFormValues>();
  const [step, setStep] = useState(resume ? steps.length - 1 : 0);
  const finalStep = step === steps.length - 1;
  const heading = useRef<HTMLHeadingElement>(null);
  const openEnded = Form.useWatch('openEnded', { form, preserve: true });
  const end = Form.useWatch('endDate', { form, preserve: true });
  const newEndDate = openEnded ? null : end;
  const water = Form.useWatch('finalWaterReading', { form, preserve: true });
  const power = Form.useWatch('finalPowerReading', { form, preserve: true });
  const oldEndDate = dayjs(newStartDate)
    .subtract(1, 'day')
    .format('YYYY-MM-DD');
  const availability = useRoomsControllerListOptions(
    {
      status: 'VACANT',
      roomId: selectedRoomId,
      transferLeaseId: lease.id,
      pageSize: 1,
      availableFrom: newStartDate,
      availableTo:
        newEndDate && newEndDate > newStartDate ? newEndDate : newStartDate,
    },
    { query: { enabled: !!selectedRoomId } },
  );
  const keys = useLeaseChargesControllerSummary(lease.id, {
    query: { enabled: step === 0 },
  });
  const values = form.getFieldsValue(true) as Partial<TransferFormValues>;
  const previewInput = {
    collectFirst: values.collectFirst,
    ...(values.collectFirst
      ? {
          newEndDate: values.openEnded ? null : values.endDate,
          rentAmount: Number(values.rentAmount),
          fees: toLeaseFeeInputs(values.fees),
        }
      : {}),
    handoverDate: newStartDate,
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
        content: '换房完成',
      });
      void navigate(`/leases/${data.renewal.leaseId}`, { replace: true });
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      void quote.refetch();
    },
  });
  const utilityInputs = {
    leaseId: lease.id,
    terminateDate: oldEndDate,
    water,
    power,
  };
  const priorRoom = [
    !apartment && lease.room?.apartment?.name,
    lease.room?.roomNo,
  ]
    .filter(Boolean)
    .join(' ');
  const targetRoom = availability.data?.data.items[0];
  const targetLabel =
    targetRoom &&
    [!apartment && targetRoom.apartmentName, targetRoom.roomNo]
      .filter(Boolean)
      .join(' ');
  const canContinue =
    (!finalStep ||
      (quote.isSuccess &&
        !quote.isFetching &&
        net != null &&
        !permissionHint)) &&
    (step !== 0 || keys.isSuccess) &&
    (step !== 1 || (availability.isSuccess && !availability.isFetching));

  function changeStep(next: number) {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  }

  /** 补收时留存本页输入，交给收款页在同一事务内完成换房。 */
  function handleFinish() {
    if (mutation.isPending || !canContinue) return;
    if (!finalStep) {
      if (step === 1 && !targetRoom) {
        Toast.show('目标房间在新租期内不可用，请调整租期或取消换房计划');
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
      changeStep(0);
      return;
    }
    if (
      !fields.initialWaterReading?.trim() ||
      !fields.initialPowerReading?.trim()
    ) {
      Toast.show('请补齐新房水表和电表起始读数');
      changeStep(1);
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
      targetRoomId: selectedRoomId,
      newEndDate: fields.openEnded ? null : fields.endDate,
      collectFirst: fields.collectFirst,
      handoverDate: newStartDate,
      transferFeeAmount: fields.transferFeeAmount?.trim()
        ? Number(fields.transferFeeAmount)
        : undefined,
      rentCycle: 'MONTHLY' as const,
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
          state: {
            leaseId: lease.id,
            transferForm: fields,
            handoverDate: newStartDate,
            targetRoomId: selectedRoomId,
          },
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
    <section className={`card-frame ${styles.panel}`}>
      <header className={styles.header}>
        <p>
          {lease.tenant?.name ?? '租客'} ·{' '}
          {step === 1 ? (targetLabel ?? '新房间') : priorRoom || '原房间'}
        </p>
        <div className={styles.step}>
          <h2 ref={heading} tabIndex={-1}>
            {steps[step]}
          </h2>
          <span aria-label={`第 ${step + 1} 步，共 3 步`}>{step + 1} / 3</span>
        </div>
        <ProgressBar percent={((step + 1) / 3) * 100} />
      </header>
      <Form
        form={form}
        initialValues={{
          ...createCheckoutSettlementInitialValues(),
          autoRenew: lease.autoRenew,
          endDate:
            lease.endDate && lease.endDate.slice(0, 10) > newStartDate
              ? lease.endDate.slice(0, 10)
              : undefined,
          openEnded: !lease.endDate,
          collectFirst: true,
          rentAmount: String(monthlyAmount(lease.rentAmount, lease.rentCycle)),
          paymentDay: String(lease.paymentDay),
          roomDepositAmount: String(lease.depositAmount),
          waterUnitPrice: String(lease.waterUnitPrice),
          powerUnitPrice: String(lease.powerUnitPrice),
          fees: toLeaseFeeFormValues(
            lease.effectiveFees ?? lease.fees,
            lease.rentCycle,
          ),
          ...resume,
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
            <Form.Submit
              block
              size="middle"

              color="primary"
              disabled={!canContinue || mutation.isPending}
              loading={mutation.isPending}
            >
              {finalStep
                ? net != null && net > 0
                  ? '前往收款'
                  : '确认换房并结算'
                : `下一步 · ${steps[step + 1]}`}
            </Form.Submit>
          </div>
        }
      >
        {step === 0 && (
          <div className={styles.fields}>
            <Form.Section title="水电结算">
              <LeaseTransferUtilities {...utilityInputs} />
            </Form.Section>
            {keys.data &&
              (keys.data.data.keyHolding !== 0 ||
                keys.data.data.keyDepositBalance > 0) && (
                <Form.Section title="钥匙退还">
                  <div className={styles.pair}>
                    <CheckoutKeyCountField leaseId={lease.id} />
                  </div>
                </Form.Section>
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
            <Form.Section title="退房费用与验收">
              <div className={styles.pair}>
                <Form.Item
                  name="transferFeeAmount"
                  label="协商换房费（元）"
                  rules={[amountRule()]}
                >
                  <Input className="field-input" inputMode="decimal" />
                </Form.Item>
                <CheckoutInspectionFeeFields fullWidthClassName="col-span-full" />
              </div>
            </Form.Section>
          </div>
        )}
        {step === 1 && (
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
              openEnded={openEnded ?? !lease.endDate}
              tenantName={lease.tenant?.name ?? '—'}
              newStartDate={newStartDate}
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
              targetRoom={targetLabel}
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
