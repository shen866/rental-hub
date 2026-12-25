import { useQuery } from '@tanstack/react-query';
import { useScope } from './useScope';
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
