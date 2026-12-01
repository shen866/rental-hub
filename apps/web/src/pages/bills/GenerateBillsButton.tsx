import { Dialog, Toast } from 'antd-mobile';
import { FileOutline } from 'antd-mobile-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useBillsControllerGenerate } from '@rental-hub/api-client';
import ActionButton from '../../components/ActionButton';
import { getErrorMessage } from '../../lib/format';

/** 按指定合同或全部生效合同补出已到出账日的单据。 */
export default function GenerateBillsButton({ leaseId }: { leaseId?: string }) {
  const cache = useQueryClient();
  const mutation = useBillsControllerGenerate({
    mutation: {
      onSuccess: async () => {
        Toast.show('生成账单完成');
        await cache.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const generate = async () => {
    const confirmed = await Dialog.confirm({
      title: '生成账单',
      content: `为${leaseId ? '当前租约' : '全部生效租约'}补出已到出账日的单据？`,
      confirmText: '确认生成',
    });
    if (confirmed && !mutation.isPending)
      mutation.mutate({ data: { leaseId } });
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
      生成账单
    </ActionButton>
  );
}
