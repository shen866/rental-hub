import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../../auth/useScope';
import { useDrawerBusy, useSuccess } from '../../../components/ui';
/** 每个页签独立跟踪写入，成功后由详情页同步合同与金额。 */
export function useLeaseWrite(
  apartmentId: string,
  changed: () => Promise<void>,
) {
  const { scope } = useScope();
  const success = useSuccess();
  const write = useMutation({
    mutationFn: async (action: (request: RequestInit) => Promise<unknown>) => {
      await action((await scope.enter(apartmentId)).request);
    },
    onSuccess: () => {
      success('已保存');
      return changed();
    },
  });
  useDrawerBusy(write.isPending);
  return write;
}
