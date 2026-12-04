import {
  getLeasesControllerPrepareCheckoutBillsUrl,
  leasesControllerPrepareCheckoutBills,
  useLeasesControllerSaveInspection,
  leasesControllerQuoteCheckoutPayment,
} from '@rental-hub/api-client';
import type {
  CheckoutInspectionDto,
  SettleCheckoutDto,
} from '@rental-hub/api-client';
import { CheckOutline, LeftOutline, RightOutline } from 'antd-mobile-icons';
import { Button, Form, Toast } from 'antd-mobile';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import SheetForm from '../../../components/SheetForm';
import { getErrorMessage } from '../../../lib/format';
import CheckoutBillList from './CheckoutBillList';
import CheckoutSettlementFields from './CheckoutSettlementFields';
import {
  createCheckoutSettlementInitialValues,
  toCheckoutInspection,
  toCheckoutSettlementDto,
  type CheckoutSettlementFormValues,
} from './checkout-settlement';

/** 提交现场退租结算；失败时保留表单。 */
export default function CheckoutSettleForm({
  leaseId,
  inspection,
  resume,
}: {
  leaseId: string;
  inspection?: CheckoutInspectionDto;
  resume?: CheckoutSettlementFormValues;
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
  const quote = useMutation({
    mutationFn: ({
      data,
    }: {
      data: SettleCheckoutDto;
      values: CheckoutSettlementFormValues;
    }) => leasesControllerQuoteCheckoutPayment(leaseId, data),
    onSuccess: async ({ data: { netAmount } }, { data, values }) => {
      await navigate(location.pathname + location.search, {
        replace: true,
        state: { checkoutForm: values, leaseId },
      });
      await navigate(`/leases/${leaseId}/collect?purpose=checkout`, {
        state: {
          leaseId,
          kind: 'checkout',
          data: {
            ...data,
            expectedNetAmount: netAmount,
          },
        },
      });
    },
    onError: (error) => {
      Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      void bills.refetch();
    },
  });

  function openCollection(values: CheckoutSettlementFormValues) {
    if (canSettle && !quote.isPending)
      quote.mutate({ data: toCheckoutSettlementDto(values), values });
  }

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
          onCollect={(statementId) => {
            const params = new URLSearchParams({ statementId });
            void navigate(location.pathname + location.search, {
              replace: true,
              state: { checkoutForm: form.getFieldsValue(), leaseId },
            });
            void navigate(`/leases/${leaseId}/collect?${params}`);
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
        onFinish={(values: CheckoutSettlementFormValues) =>
          void openCollection(values)
        }
        submitAction={
          <Button
            size="small"
            color="primary"
            loading={quote.isPending}
            disabled={quote.isPending || (step === 1 && !canSettle)}
            onClick={() =>
              step === 0 ? void continueToSettlement() : form.submit()
            }
          >
            <span aria-hidden="true">
              {step === 0 ? <RightOutline /> : <CheckOutline />}
            </span>
            {step === 0 ? '下一步：核对历史账单' : '前往登记收付'}
          </Button>
        }
        footer={
          <div className="flex gap-2">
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
                disabled={quote.isPending}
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
          className="grid grid-flow-col auto-cols-fr bg-surface border border-solid border-line rounded-ui-card py-3 px-2
            gap-2 [margin:var(--space-8)_0_var(--space-20)]"
          aria-label="退房结算步骤"
        >
          <span
            className={`scope-workflow-workflow-step relative flex min-w-0 flex-col items-center gap-1 text-center text-ui-caption leading-ui-body text-muted [&:not(:last-child)::after]:content-[''] [&:not(:last-child)::after]:absolute [&:not(:last-child)::after]:start-[calc(50%_+_17px)] [&:not(:last-child)::after]:top-2.75 [&:not(:last-child)::after]:w-[calc(100%_-_26px)] [&:not(:last-child)::after]:[border-top:1px_solid_var(--line)] [&>span]:w-5.5 [&>span]:h-5.5 [&>span]:shrink-0 [&>span]:grid [&>span]:place-items-center [&>span]:border [&>span]:border-solid [&>span]:border-line [&>span]:rounded-[50%] [&>span]:bg-surface [&>span]:text-muted [&>span]:text-ui-caption${step === 0 ? '[.scope-workflow-workflow-step&]:text-primary [.scope-workflow-workflow-step&]:font-semibold [.scope-workflow-workflow-step&>span]:border-primary [.scope-workflow-workflow-step&>span]:bg-primary [.scope-workflow-workflow-step&>span]:[color:var(--adm-color-text-light-solid)]' : '[.scope-workflow-workflow-step&>span]:text-status-success [.scope-workflow-workflow-step&>span]:border-status-success [.scope-workflow-workflow-step&>span]:bg-surface-success'}`}
          >
            <span>1</span>验收与租金
          </span>
          <span
            className={`scope-workflow-workflow-step relative flex min-w-0 flex-col items-center gap-1 text-center text-ui-caption leading-ui-body text-muted [&:not(:last-child)::after]:content-[''] [&:not(:last-child)::after]:absolute [&:not(:last-child)::after]:start-[calc(50%_+_17px)] [&:not(:last-child)::after]:top-2.75 [&:not(:last-child)::after]:w-[calc(100%_-_26px)] [&:not(:last-child)::after]:[border-top:1px_solid_var(--line)] [&>span]:w-5.5 [&>span]:h-5.5 [&>span]:shrink-0 [&>span]:grid [&>span]:place-items-center [&>span]:border [&>span]:border-solid [&>span]:border-line [&>span]:rounded-[50%] [&>span]:bg-surface [&>span]:text-muted [&>span]:text-ui-caption${step === 1 ? '[.scope-workflow-workflow-step&]:text-primary [.scope-workflow-workflow-step&]:font-semibold [.scope-workflow-workflow-step&>span]:border-primary [.scope-workflow-workflow-step&>span]:bg-primary [.scope-workflow-workflow-step&>span]:[color:var(--adm-color-text-light-solid)]' : ''}`}
          >
            <span>2</span>核对历史账单
          </span>
        </div>
        <CheckoutSettlementFields step={step} leaseId={leaseId} />
      </SheetForm>
    </>
  );
}
