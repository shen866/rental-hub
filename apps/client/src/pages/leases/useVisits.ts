import { visitsEnabled } from '../../features';
import {
  operatingScopeControllerResolve,
  visitsControllerList,
} from '@rental-hub/api-client';
import { useQuery } from '@tanstack/react-query';
import { allPages } from '../../lib/allPages';
import { useScope } from '../../auth/useScope';

/** 预约属于账号。工作台、招租和历史共用一份结果，不能逐栋累加。 */
export function useVisits(enabled = true) {
  const { scope } = useScope();
  return useQuery({
    queryKey: [...scope.queryKey, 'account-visits'],
    enabled: visitsEnabled && enabled,
    queryFn: async ({ signal }) => {
      const { data } = await operatingScopeControllerResolve(
        { type: 'ALL', permission: 'room:view' },
        { signal },
      );
      const allowed = (permission: string) =>
        data.apartments.some(
          (a) =>
            a.permissions.includes('*') || a.permissions.includes(permission),
        );
      const access = allowed('lease:view');
      const manage = allowed('lease:manage');
      const items = access
        ? await allPages((page, pageSize) =>
            visitsControllerList({ page, pageSize }, { signal }),
          )
        : [];
      return { access, manage, items };
    },
  });
}
