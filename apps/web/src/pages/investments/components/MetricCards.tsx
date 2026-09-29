import { Card, Col, Row, Typography } from 'antd';
import type {
  MetricCardData,
  MetricKey,
} from '../../../lib/investment/metrics';

interface MetricCardsProps {
  cards: MetricCardData[];
  /** 点击卡片打开对应指标的计算过程（值为「—」的卡片不可点） */
  onOpen: (key: MetricKey) => void;
}

/** 详情页指标卡网格：8 项收益指标，IRR 高亮，点击展开计算过程 */
export default function MetricCards({ cards, onOpen }: MetricCardsProps) {
  return (
    <Row gutter={[12, 12]}>
      {cards.map((card) => {
        const muted = card.value === '—';
        return (
          <Col xs={12} sm={8} md={6} key={card.key}>
            <Card
              size="small"
              hoverable={!muted}
              onClick={() => {
                if (!muted) onOpen(card.key);
              }}
              styles={{
                body: {
                  padding: '12px 16px',
                  cursor: muted ? 'default' : 'pointer',
                },
              }}
            >
              <div style={{ fontSize: 13, color: 'rgba(0,0,0,0.65)' }}>
                {card.name}
              </div>
              <div
                style={{
                  fontSize: 20,
                  fontWeight: 600,
                  margin: '4px 0',
                  color: card.highlight ? '#1677ff' : 'rgba(0,0,0,0.88)',
                }}
              >
                {card.value}
              </div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {card.desc}
              </Typography.Text>
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}
