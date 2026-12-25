import { useMutation } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { useDrawerBusy, useSuccess } from '../../components/ui';

export function useRecurringWrite<T>(
  apartmentId: string,
  changed: () => Promise<unknown>,
  run: (input: T, request: RequestInit) => Promise<unknown>,
) {
  const { scope } = useScope();
  const success = useSuccess();
  const save = useMutation({
    mutationFn: async (input: T) => {
      await run(input, (await scope.enter(apartmentId)).request);
    },
    onSuccess: async () => {
      success('约定费用已更新');
      await changed();
    },
  });
  useDrawerBusy(save.isPending);
  return save;
}
