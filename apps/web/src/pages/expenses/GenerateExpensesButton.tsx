import { Dialog, Toast } from 'antd-mobile';
import { FileOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useExpensesControllerGenerate } from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import { getErrorMessage } from '../../lib/format';

/** 按指定合同或全部生效合同补出已到出账日的单据。 */
export default function GenerateExpensesButton({
  masterLeaseId,
}: {
  masterLeaseId?: string;
}) {
  const cache = useQueryClient();
  const mutation = useExpensesControllerGenerate({
    mutation: {
      onSuccess: async () => {
        Toast.show('生成应付完成');
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const generate = async () => {
    const confirmed = await Dialog.confirm({
      title: '生成应付',
      content: `为${masterLeaseId ? '当前拿房合同' : '全部生效拿房合同'}补出已到出账日的单据？`,
      confirmText: '确认生成',
    });
    if (confirmed && !mutation.isPending)
      mutation.mutate({ data: { masterLeaseId } });
  };
  return (
    <ActionButton
      icon={<FileOutline />}
      size="small"
      fill="outline"
      onClick={() => void generate()}
      loading={mutation.isPending}
      disabled={mutation.isPending}
    >
      生成应付
    </ActionButton>
  );
}
