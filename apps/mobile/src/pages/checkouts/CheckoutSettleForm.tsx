import { Button, Form, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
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

  return (
    <Form
      initialValues={createCheckoutSettlementInitialValues(initialValues)}
      onFinish={submit}
      footer={
        <Button
          block
          color="primary"
          type="submit"
          loading={mutation.isPending}
          disabled={mutation.isPending}
        >
          现场结清并完成退租
        </Button>
      }
    >
      <CheckoutSettlementFields />
    </Form>
  );
}
