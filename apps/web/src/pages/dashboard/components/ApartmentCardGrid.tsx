import { Card, Empty, Skeleton } from 'antd';
import type { ApartmentCardData } from '../useDashboardData';
import ApartmentStatCard from './ApartmentStatCard';

interface ApartmentCardGridProps {
  cards: ApartmentCardData[];
  loading: boolean;
}

/** 分公寓统计：每个公寓一张卡片，加载中显示骨架屏，无公寓时显示空状态 */
export default function ApartmentCardGrid({
  cards,
  loading,
}: ApartmentCardGridProps) {
  return (
    <section className="ux-dash-section">
      {loading ? (
        <div className="ux-apt-grid">
          {Array.from({ length: 3 }, (_, i) => (
            <Card key={i}>
              <Skeleton active paragraph={{ rows: 2 }} />
            </Card>
          ))}
        </div>
      ) : cards.length === 0 ? (
        <Card>
          <Empty description="暂无公寓" />
        </Card>
      ) : (
        <div className="ux-apt-grid">
          {cards.map((card) => (
            <ApartmentStatCard key={card.apartmentId} card={card} />
          ))}
        </div>
      )}
    </section>
  );
}
