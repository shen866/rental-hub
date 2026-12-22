import { useQuery } from '@tanstack/react-query';
import type { PaymentMethod } from '@rental-hub/api-client';
import { useScope } from '../auth/useScope';
export { today } from './today';
export const read = (form: FormData, key: string) =>
  (form.get(key) as string | null)?.trim() ?? '';
export function receipt(form: FormData, requestId: string) {
  return {
    requestId,
    amount: Number(read(form, 'amount')),
    method: read(form, 'method') as PaymentMethod,
  };
}
/** 每个读取都绑定当前会员并继承取消信号。 */
export function useRead<T extends { data: unknown }>(
  id: string,
  key: unknown[],
  load: (request: RequestInit) => Promise<T>,
  enabled = true,
) {
  const { scope } = useScope();
  return useQuery({
    queryKey: [...scope.queryKey, id, ...key],
    enabled,
    queryFn: async ({ signal }) => {
      const target = await scope.enter(id);
      const { data } = await load({ ...target.request, signal });
      if (data == null) throw Error('单据不存在');
      return data as Exclude<T['data'], void | null>;
    },
  });
}
