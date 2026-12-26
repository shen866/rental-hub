import {
  apartmentsControllerGetById,
  masterLeasesControllerGetById,
  masterLeasesControllerList,
  type WorkspaceCardDto,
} from '@rental-hub/api-client';
import { useQuery } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { useRead } from '../../auth/useRead';
import { allPages } from '../../lib/allPages';

/** 工作台传入已授权摘要。其他入口只请求目标公寓，不从尚未加载完整的房间矩阵推导统计。 */
export function useApartmentDetail(id: string, summary?: WorkspaceCardDto) {
  const { scope, can } = useScope();
  const profile = useRead(
    id,
    ['profile'],
    (r) => apartmentsControllerGetById(id, r),
    can(id, 'apartment:view'),
  );
  const metrics = useQuery({
    queryKey: [...scope.queryKey, id, 'apartment-summary'],
    enabled:
      !summary &&
      ['room:view', 'bill:view', 'lease:view'].some((permission) =>
        can(id, permission),
      ),
    queryFn: async ({ signal }) => {
      const { data } = await scope.workspace.summary(
        { apartmentIds: [id] },
        signal,
      );
      const card = data.apartments.find((item) => item.apartmentId === id);
      if (!card) throw Error('未能读取公寓经营概况');
      return card;
    },
  });
  const canSeeContract = can(id, 'master_lease:view');
  // 只有合同权限、没有公寓档案权限的岗位也可以从楼栋查看当前合同。
  const contracts = useRead(
    id,
    ['current-contract'],
    async (r) => ({
      data: await allPages((page, pageSize) =>
        masterLeasesControllerList({ page, pageSize }, r),
      ),
    }),
    canSeeContract && !can(id, 'apartment:view'),
  );
  const linked = contracts.data?.find((m) => m.performanceStatus !== 'ENDED');
  const contractId = profile.data?.currentMasterLeaseId ?? linked?.id;
  const contract = useRead(
    id,
    ['master', contractId],
    (r) => masterLeasesControllerGetById(contractId, r),
    canSeeContract && !!contractId && !linked,
  );
  return {
    profile,
    metrics,
    card: summary ?? metrics.data,
    contractId,
    lease: linked ?? contract.data,
    leaseQuery: can(id, 'apartment:view') ? contract : contracts,
  };
}
