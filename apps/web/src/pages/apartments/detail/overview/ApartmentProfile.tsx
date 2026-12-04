import { Tag } from 'antd-mobile';
import type { Apartment } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../../lib/status-color';
import { apartmentStatusLabels } from '../../../../lib/labels';

/** 在概览卡片标题展示公寓名称和状态，下一行显示地址与房间数。 */
export default function ApartmentProfile({
  apartment,
}: {
  apartment: Apartment;
}) {
  const roomCount = apartment.rooms?.length ?? 0;

  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-center gap-y-1 gap-x-2 [&_h2]:text-ink [&_h2]:text-ui-title [&_h2]:[overflow-wrap:anywhere]">
        <h2>{apartment.name}</h2>
        <Tag
          className="status-tag"
          color={mobileStatusColor(apartment.status)}
          fill="outline"
        >
          {apartmentStatusLabels[apartment.status] ?? apartment.status}
        </Tag>
      </div>
      <p className="text-muted text-ui-meta [overflow-wrap:anywhere]">
        {apartment.address} · {roomCount} 间房
      </p>
    </div>
  );
}
