import type { Posting } from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useScope } from '../../../auth/useScope';
import { read } from '@rental-hub/frontend/read';
export type OperatingWrite = {
  id: string;
  run: (form: FormData, request: RequestInit, key: string) => Promise<unknown>;
  posting?: [Posting['operation'], string, number?];
  invalidate?: 'apartment' | 'scope';
};
/** 写入始终重新核对会员。仅影响当前公寓的写入可指定 apartment，其他写入同时刷新跨公寓汇总。 */
export function useOperatingWrite({
  id,
  run,
  posting,
  invalidate = 'scope',
}: OperatingWrite) {
  const { scope } = useScope();
  const client = useQueryClient();
  return async (form: FormData) => {
    const target = await scope.enter(id);
    const intent =
      posting &&
      target.cash.posting({
        operation: posting[0],
        targetId: posting[1],
        amount: posting[2] ?? Number(read(form, 'amount')),
        method: (read(form, 'method') || undefined) as Posting['method'],
      });
    const submitted =
      (await run(
        form,
        intent?.request ?? target.request,
        intent?.requestId ?? crypto.randomUUID(),
      )) !== false;

    if (submitted)
      await client.invalidateQueries({
        queryKey:
          invalidate === 'apartment' ? [...scope.queryKey, id] : scope.queryKey,
      });
    return submitted;
  };
}
