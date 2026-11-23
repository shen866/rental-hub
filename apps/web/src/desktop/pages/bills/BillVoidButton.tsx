import { App, Button, Typography } from 'antd';
import {
  billVoidConfirmation,
  useBillsControllerVoid,
  type Bill,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

/** 在提交作废前按账单类型展示后果，并在请求完成前防止重复提交。 */
export function BillVoidButton({
  bill,
  onVoided,
}: {
  bill: Bill;
  onVoided: () => void;
}) {
  const { modal, message } = App.useApp();
  const showError = useErrorMessage();
  const mutation = useBillsControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('账单已作废');
        onVoided();
      },
    },
  });
  const confirmation = billVoidConfirmation(bill);

  return (
    <Button
      danger
      size="small"
      loading={mutation.isPending}
      onClick={() => {
        modal.confirm({
          title: confirmation.title,
          content: confirmation.effects.map((effect) => (
            <Typography.Paragraph key={effect}>{effect}</Typography.Paragraph>
          )),
          okText: '确认作废',
          cancelText: '取消',
          okButtonProps: { danger: true },
          onOk: () =>
            mutation.mutateAsync({ id: bill.id }).catch((error) => {
              showError(error);
              throw error;
            }),
        });
      }}
    >
      作废
    </Button>
  );
}
