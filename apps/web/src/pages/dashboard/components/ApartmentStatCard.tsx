import { Card, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import { MoneyText } from '../../../components';
import { formatPercent } from '../../../lib/format';
import type { ApartmentCardData } from '../useDashboardData';

interface ApartmentStatCardProps {
  card: ApartmentCardData;
}

/** 分公寓统计卡片：房间状态计数 + 该公寓当月收入 / 支出 / 利润，点击进公寓详情 */
export default function ApartmentStatCard({ card }: ApartmentStatCardProps) {
  const navigate = useNavigate();
  const { roomCounts: r } = card;

  return (
    <Card
      className="ux-apt-card"
      hoverable
      onClick={() => void navigate(`/apartments/${card.apartmentId}`)}
      title={card.name}
      extra={<Tag color="blue">入住率 {formatPercent(card.occupancy)}</Tag>}
    >
      <div className="ux-apt-rooms">
        <Tag color="green">已租 {r.occupied}</Tag>
        <Tag color="blue">空置 {r.vacant}</Tag>
        <Tag color="orange">维修 {r.maintenance}</Tag>
        <Tag>自用 {r.selfUse}</Tag>
      </div>
      <div className="ux-apt-fin">
        <div className="f-item">
          <span className="f-label">收入</span>
          <MoneyText value={card.receivable} />
        </div>
        <div className="f-item">
          <span className="f-label">支出</span>
          <MoneyText value={card.payable} />
        </div>
        <div className="f-item">
          <span className="f-label">利润</span>
          <MoneyText
            value={card.grossProfit}
            tone={card.grossProfit < 0 ? 'red' : 'green'}
          />
        </div>
      </div>
    </Card>
  );
}
