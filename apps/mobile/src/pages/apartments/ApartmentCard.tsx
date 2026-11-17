import type { Apartment } from '@rental-hub/api-client';
import { Tag } from 'antd-mobile';
import EntityCard from '../../components/EntityCard';
import StatusTag from '../../components/StatusTag';
import { formatMoney } from '../../lib/format';
import { apartmentStatusLabels } from '../../lib/labels';

/** 公寓列表卡片，按经营阶段展示房间或投资指标。 */
export default function ApartmentCard({
  apartment,
  onClick,
}: {
  apartment: Apartment;
  onClick: () => void;
}) {
  const rooms = apartment.rooms ?? [];
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;
  const vacant = rooms.filter((room) => room.status === 'VACANT').length;
  const targetRent = rooms.reduce(
    (sum, room) => sum + (room.targetRent ?? 0),
    0,
  );
  const active = apartment.status === 'OPERATING';
  return (
    <EntityCard
      entityType="apartment"
      title={apartment.name}
      subtitle={apartment.address}
      status={
        <div className="inline-actions">
          <StatusTag
            status={apartment.status}
            label={apartmentStatusLabels[apartment.status]}
          />
          {apartment.isRenovating && <Tag color="warning">装修中</Tag>}
        </div>
      }
      onClick={onClick}
      ariaLabel={`查看公寓${apartment.name}`}
    >
      <div className="entity-metrics">
        <div className="metric">
          <span className="metric-label">房间总数</span>
          <strong className="metric-value">{rooms.length} 间</strong>
        </div>
        {active ? (
          <>
            <div className="metric">
              <span className="metric-label">已租 / 空置</span>
              <strong className="metric-value">
                {occupied} / {vacant}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">当前状态</span>
              <strong className="metric-value">经营中</strong>
            </div>
          </>
        ) : (
          <>
            <div className="metric">
              <span className="metric-label">目标月租</span>
              <strong className="metric-value">
                {formatMoney(targetRent)}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">房间</span>
              <strong className="metric-value">
                {apartment.rooms?.length ?? 0} 间
              </strong>
            </div>
          </>
        )}
      </div>
    </EntityCard>
  );
}
