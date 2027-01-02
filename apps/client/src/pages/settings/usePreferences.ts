import {
  apartmentAdminControllerSettings,
  apartmentAdminControllerUpdateSettings,
  type ApartmentSettingsDto,
} from '@rental-hub/api-client';
import { useFeedback } from '@rental-hub/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useRead } from '../../auth/useRead';
import { useScope } from '../../auth/useScope';

type Change = Partial<ApartmentSettingsDto>;

export function usePreferences(id: string) {
  const { scope } = useScope();
  const client = useQueryClient();
  const feedback = useFeedback();
  const key = [...scope.queryKey, id, 'settings'];
  const query = useRead(id, ['settings'], (r) =>
    apartmentAdminControllerSettings(r),
  );
  const [pending, setPending] = useState<Change[]>([]);
  // 接口整组写入。按公寓串行执行，每次只在最近成功的数据上合并本次修改。
  const save = useMutation({
    scope: { id: JSON.stringify(key) },
    onMutate: (change: Change) => setPending((items) => [...items, change]),
    mutationFn: async (change: Change) => {
      const { request } = await scope.enter(id);
      await client.cancelQueries({ queryKey: key });
      const current = client.getQueryData<ApartmentSettingsDto>(key);
      if (!current) throw Error('请重新读取高级设置');
      const result = await apartmentAdminControllerUpdateSettings(
        { ...current, ...change },
        request,
      );
      return result.data;
    },
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, data);
      void client.invalidateQueries({
        queryKey: scope.queryKey,
        predicate: (q) => q.queryKey.at(-1) !== 'settings',
      });
    },
    onError: () => feedback('设置保存失败，已恢复原值', 'error'),
    onSettled: (_, __, change) =>
      setPending((items) => items.filter((item) => item !== change)),
  });
  const settings =
    query.data &&
    pending.reduce<ApartmentSettingsDto>(
      (values, change) => ({ ...values, ...change }),
      query.data,
    );
  return { query, settings, save: save.mutate, saving: pending.length > 0 };
}
