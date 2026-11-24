import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import ActionButton from '../../components/ActionButton';
import { Form, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  getBillsControllerListQueryKey,
  getCheckoutsControllerGetByIdQueryKey,
  getCheckoutsControllerListQueryKey,
  getLeasesControllerGetByIdQueryKey,
  getLeasesControllerListQueryKey,
  getRoomsControllerListQueryKey,
  useCheckoutsControllerSettle,
} from '@rental-hub/api-client';
import CheckoutSettlementFields from '../../components/CheckoutSettlementFields';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from '../../lib/checkout-settlement';
import { getErrorMessage } from '../../lib/format';
import workflowStyles from '../../styles/workflow.module.css';

interface CheckoutSettleFormProps {
  checkoutId: string;
  leaseId: string;
  initialValues: {
    damageDeduction?: number | null;
    finalWaterReading?: number | null;
    finalPowerReading?: number | null;
    inspectionNote?: string | null;
  };
}

/** 提交真实退租结算；失败保留表单，成功后刷新合同、验收、账单及房态查询。 */
export default function CheckoutSettleForm({
  checkoutId,
  leaseId,
  initialValues,
}: CheckoutSettleFormProps) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm<CheckoutSettlementFormValues>();
  const [step, setStep] = useState<0 | 1>(0);
  const mutation = useCheckoutsControllerSettle({
    mutation: {
      onSuccess: async () => {
        Toast.show({
          icon: 'success',
          content: '结算完成，合同与房间状态已更新',
        });
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: getLeasesControllerGetByIdQueryKey(leaseId),
          }),
          queryClient.invalidateQueries({
            queryKey: getLeasesControllerListQueryKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: getCheckoutsControllerGetByIdQueryKey(checkoutId),
          }),
          queryClient.invalidateQueries({
            queryKey: getCheckoutsControllerListQueryKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: getBillsControllerListQueryKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: getRoomsControllerListQueryKey(),
          }),
        ]);
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  const submit = (values: CheckoutSettlementFormValues) => {
    mutation.mutate({
      id: checkoutId,
      data: toCheckoutSettlementDto(values),
    });
  };

  const continueToSettlement = async () => {
    const rentMode = (
      form.getFieldValue('rentSettlementMode') as
        CheckoutSettlementFormValues['rentSettlementMode'] | undefined
    )?.[0];
    try {
      await form.validateFields([
        'rentSettlementMode',
        ...(rentMode === 'DAILY' ? ['dailyRent'] : []),
      ]);
      setStep(1);
    } catch {
      return;
    }
  };

  return (
    <Form
      form={form}
      initialValues={createCheckoutSettlementInitialValues(initialValues)}
      onFinish={submit}
      footer={
        <div className={workflowStyles.workflowFooter}>
          {step === 1 && (
            <ActionButton
              icon={<LeftOutline />}
              fill="outline"
              disabled={mutation.isPending}
              onClick={() => setStep(0)}
            >
              上一步
            </ActionButton>
          )}
          <ActionButton
            icon={step === 0 ? <RightOutline /> : <CheckOutline />}
            block
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending}
            onClick={() =>
              step === 0 ? void continueToSettlement() : form.submit()
            }
          >
            {step === 0 ? '下一步：结算方式' : '确认结算并完成退租'}
          </ActionButton>
        </div>
      }
    >
      <div
        className={workflowStyles.workflowStepIndicator}
        aria-label="退房结算步骤"
      >
        <span
          className={`${workflowStyles.workflowStep}${step === 0 ? ` ${workflowStyles.isCurrent}` : ` ${workflowStyles.isComplete}`}`}
        >
          <span>1</span>验收与租金
        </span>
        <span
          className={`${workflowStyles.workflowStep}${step === 1 ? ` ${workflowStyles.isCurrent}` : ''}`}
        >
          <span>2</span>收付与确认
        </span>
      </div>
      <CheckoutSettlementFields step={step} leaseId={leaseId} />
    </Form>
  );
}
