import {
  getLeasesControllerPrepareCheckoutBillsUrl,
  leasesControllerPrepareCheckoutBills,
  useLeasesControllerSaveInspection,
  useLeasesControllerSettleCheckoutPlan,
} from '@rental-hub/api-client';
import type { CheckoutInspectionDto } from '@rental-hub/api-client';
import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import { Button, Form, Toast } from 'antd-mobile';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import SheetForm from '../../components/SheetForm';
import { getErrorMessage } from '../../lib/format';
import CheckoutBillList from './CheckoutBillList';
import CheckoutSettlementFields from './CheckoutSettlementFields';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutInspection,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from './checkout-settlement';
import workflowStyles from '../../styles/workflow.module.css';

/** 提交现场退租结算；失败时保留表单。 */
export default function CheckoutSettleForm({
  leaseId,
  inspection,
  resume,
  onFinished,
}: {
  leaseId: string;
  inspection?: CheckoutInspectionDto;
  resume?: CheckoutSettlementFormValues;
  onFinished: (checkoutId: string) => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<CheckoutSettlementFormValues>();
  const [step, setStep] = useState<0 | 1>(resume ? 1 : 0);
  const billsUrl = getLeasesControllerPrepareCheckoutBillsUrl(leaseId);
  const bills = useQuery({
    queryKey: [billsUrl],
    queryFn: ({ signal }) =>
      leasesControllerPrepareCheckoutBills(leaseId, { signal }),
    enabled: step === 1,
    staleTime: 0,
  });
  const canSettle =
    bills.isSuccess && !bills.isFetching && bills.data.data.length === 0;
  const save = useLeasesControllerSaveInspection({
    mutation: {
      onSuccess: async () => {
        Toast.show('验收记录已保存');
        await queryClient.invalidateQueries();
      },
      onError: (error) => {
        Toast.show(getErrorMessage(error));
      },
    },
  });
  const saveInspection = async () => {
    const fields = await form.validateFields([
      'inspectionNote',
      'damageDeduction',
      'finalWaterReading',
      'finalPowerReading',
    ]);
    save.mutate({ id: leaseId, data: toCheckoutInspection(fields) });
  };
  const mutation = useLeasesControllerSettleCheckoutPlan({
    mutation: {
      onSuccess: async (result) => {
        Toast.show({
          icon: 'success',
          content: '结算完成，合同与房间状态已更新',
        });
        onFinished(result.data.checkoutId);
        await queryClient.invalidateQueries({
          predicate: ({ queryKey }) => queryKey[0] !== billsUrl,
        });
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
        void bills.refetch();
      },
    },
  });

  const submit = (values: CheckoutSettlementFormValues) => {
    if (!canSettle || mutation.isPending) return;
    const data = toCheckoutSettlementDto(values);
    if (values.settlementDirection?.[0] === 'COLLECT') {
      void navigate(`/leases/${leaseId}/collect?purpose=checkout`, {
        state: { leaseId, kind: 'checkout', data },
      });
      return;
    }
    mutation.mutate({ id: leaseId, data });
  };

  const continueToSettlement = async () => {
    const rentMode = (
      form.getFieldValue('rentSettlementMode') as
        CheckoutSettlementFormValues['rentSettlementMode'] | undefined
    )?.[0];
    try {
      await form.validateFields([
        'damageDeduction',
        'keyRefundAmount',
        'rentSettlementMode',
        ...(rentMode === 'DAILY' ? ['dailyRent'] : []),
      ]);
      setStep(1);
    } catch {
      return;
    }
  };

  return (
    <>
      {step === 1 && (
        <CheckoutBillList
          onCollect={(billIds) => {
            const params = new URLSearchParams(
              billIds.map((id) => ['billId', id]),
            );
            void navigate(location.pathname + location.search, {
              replace: true,
              state: { checkoutForm: form.getFieldsValue(), leaseId },
            });
            void navigate(`/leases/${leaseId}/collect?${params}`, {
              state: { returnToCheckout: true },
            });
          }}
          bills={bills.data?.data}
          loading={bills.isFetching}
          error={bills.error}
          onRetry={() => void bills.refetch()}
        />
      )}
      <SheetForm
        form={form}
        initialValues={
          resume ?? createCheckoutSettlementInitialValues(inspection)
        }
        onFinish={submit}
        submitAction={
          <Button
            size="small"
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending || (step === 1 && !canSettle)}
            onClick={() =>
              step === 0 ? void continueToSettlement() : form.submit()
            }
          >
            <span aria-hidden="true">
              {step === 0 ? <RightOutline /> : <CheckOutline />}
            </span>
            {step === 0 ? '下一步：结算方式' : '确认结算并完成退租'}
          </Button>
        }
        footer={
          <div className={workflowStyles.workflowFooter}>
            {step === 0 && (
              <Button
                size="small"
                loading={save.isPending}
                onClick={() => void saveInspection()}
              >
                <CheckOutline aria-hidden="true" />
                保存验收
              </Button>
            )}
            {step === 1 && (
              <Button
                size="small"
                fill="outline"
                disabled={mutation.isPending}
                onClick={() => setStep(0)}
              >
                <LeftOutline aria-hidden="true" />
                上一步
              </Button>
            )}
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
      </SheetForm>
    </>
  );
}
