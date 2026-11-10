import { Alert, Button, Card, Descriptions, Flex } from 'antd';
import type { Settlement } from '@rental-hub/api-client';
import { EnumStatusTag, StatusTag } from '../../../components';
import { BILL_STATUS } from '../../../constants/enums';
import {
  terminationReasonLabel,
  type SettlementBillView,
} from '../../../lib/checkout';
import { formatAmount, formatDate } from '../../../lib/format';

interface TenantSettlementCardProps {
  settlement: Settlement | null;
  bill: SettlementBillView | undefined;
  /** 周期账单未收金额（> 0 时展示去收款提醒） */
  unpaidAmount: number;
  onCollect: () => void;
}

/** 租客侧结算单：结算口径摘要 + 轧差结算账单明细 */
export default function TenantSettlementCard({
  settlement,
  bill,
  unpaidAmount,
  onCollect,
}: TenantSettlementCardProps) {
  if (!settlement) return null;
  const isDaily = settlement.rentSettlementMode === 'DAILY';

  return (
    <>
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2, md: 3 }}
        style={{ marginBottom: 16 }}
      >
        <Descriptions.Item label="租金结算方式">
          {isDaily ? '转日租结算' : '按完整月结算'}
        </Descriptions.Item>
        {isDaily && (
          <Descriptions.Item label="日租计费依据" span={2}>
            {formatDate(settlement.dailyRentStartDate)} 至结算退租日，
            {settlement.dailyRentDays} 天 ×{' '}
            {formatAmount(settlement.dailyRent ?? 0)} 元/天
          </Descriptions.Item>
        )}
        <Descriptions.Item label="租金调整净额（正=补收、负=多退）">
          {formatAmount(settlement.rentAdjustmentAmount)} 元
        </Descriptions.Item>
        <Descriptions.Item label="退租发起方式">
          {terminationReasonLabel(settlement.terminationReason)}
        </Descriptions.Item>
        <Descriptions.Item label="应退押金（扣减见轧差明细）">
          {formatAmount(settlement.depositReturnedAmount)} 元
        </Descriptions.Item>
      </Descriptions>

      {bill && (
        <Card size="small" title="轧差结算账单" style={{ marginBottom: 16 }}>
          <Descriptions size="small" column={1}>
            {(bill.items ?? []).map((item) => (
              <Descriptions.Item key={item.id} label={item.name}>
                <span
                  style={{
                    fontVariantNumeric: 'tabular-nums',
                    color: item.amount < 0 ? 'var(--success)' : 'var(--text-1)',
                  }}
                >
                  {item.amount < 0 ? '− ' : '+ '}
                  {formatAmount(Math.abs(item.amount))}
                </span>
              </Descriptions.Item>
            ))}
            <Descriptions.Item label="轧差净额">
              <Flex align="baseline" gap={8}>
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {formatAmount(bill.totalAmount)} 元
                </strong>
                {/* 负账单 UNPAID 是待退付而非待收：BILL_STATUS 通用标签为「未收」，此处按轧差方向改写 */}
                {bill.status === 'UNPAID' && bill.totalAmount < 0 ? (
                  <StatusTag tone="amber">未退付</StatusTag>
                ) : (
                  <EnumStatusTag map={BILL_STATUS} value={bill.status} />
                )}
              </Flex>
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}

      {unpaidAmount > 0 && (
        <Alert
          type="info"
          showIcon
          title={`周期账单未收 ${formatAmount(unpaidAmount)} 元`}
          description="原周期账单保持不变，请到账单列表按原额继续收取。"
          action={
            <Button type="primary" onClick={onCollect}>
              去收款
            </Button>
          }
        />
      )}
    </>
  );
}
