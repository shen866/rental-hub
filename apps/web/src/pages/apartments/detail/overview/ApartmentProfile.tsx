import { Tag } from 'antd-mobile';
import type { ReactNode } from 'react';
import {
  useMasterLeasesControllerList,
  useMasterLeasesControllerGetById,
  type Apartment,
} from '@rental-hub/api-client';
import { useAuth } from '../../../../auth/AuthContext';
import { hasPermission } from '../../../../lib/permissions';
import { formatDate } from '../../../../lib/format';
import { mobileStatusColor } from '../../../../lib/status-color';
import {
  apartmentStatusLabels,
  masterLeaseStatusLabels,
  masterLeaseExitMethods,
  masterLeaseExitLabels,
} from '../../../../lib/labels';

/** 在概览卡片标题展示公寓名称和状态，下一行显示地址与房间数。 */
export default function ApartmentProfile({
  apartment,
  action,
}: {
  apartment: Apartment;
  action?: ReactNode;
}) {
  const { user } = useAuth();
  const canView = hasPermission(user, 'master_lease:view');
  const currentId = apartment.currentMasterLeaseId;
  const current = useMasterLeasesControllerGetById(currentId ?? '', {
    query: { enabled: canView && !!currentId },
  });
  const contracts = useMasterLeasesControllerList(
    { apartmentId: apartment.id, pageSize: 1 },
    {
      query: {
        enabled: canView && !currentId && apartment.status === 'CLOSED',
      },
    },
  );
  const lease =
    (canView &&
      (currentId
        ? current.data?.data
        : apartment.status === 'CLOSED' && contracts.data?.data.items[0])) ||
    undefined;
  const roomCount = apartment.rooms?.length ?? 0;

  return (
    <div className="grid min-w-0 gap-1">
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-y-1 gap-x-2 [&_h2]:text-ink [&_h2]:text-ui-title [&_h2]:[overflow-wrap:anywhere]">
          <h2>{apartment.name}</h2>
          <Tag
            className="status-tag"
            color={mobileStatusColor(apartment.status)}
            fill="outline"
          >
            {apartmentStatusLabels[apartment.status] ?? apartment.status}
          </Tag>
          {lease && (
            <Tag fill="outline">
              合同{masterLeaseStatusLabels[lease.status]}
            </Tag>
          )}
          {lease?.performanceStatus === 'AWAITING_TAKEOVER' && (
            <Tag fill="outline">待接管</Tag>
          )}
          {lease?.exitMethod && (
            <span>
              {masterLeaseExitMethods[lease.exitMethod]} ·{' '}
              {masterLeaseExitLabels[lease.exitProgress]}
              {lease.terminatedAt && ' · ' + formatDate(lease.terminatedAt)}
            </span>
          )}
        </div>
        {action}
      </header>
      <p className="text-muted text-ui-meta [overflow-wrap:anywhere]">
        {apartment.address} · {roomCount} 间房
      </p>
    </div>
  );
}
