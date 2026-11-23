import { Alert, Card, Descriptions, Flex } from 'antd';
import type { Bill, Settlement } from '@rental-hub/api-client';
import { EnumStatusTag, StatusTag } from '../../../components';
import { BILL_STATUS } from '../../../constants/enums';
import { terminationReasonLabel } from '../../../lib/checkout';
import { formatAmount, formatDate } from '../../../lib/format';

interface TenantSettlementCardProps {
  settlement: Settlement | null;
  bills: Bill[];
  /** 周期账单未收金额（> 0 时展示未收提醒） */
  unpaidAmount: number;
}

/** 租客侧结算单：结算口径摘要 + 轧差结算账单明细 */
export default function TenantSettlementCard({
  settlement,
  bills,
  unpaidAmount,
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

      {bills.length > 0 && (
        <Card size="small" title="结算账单" style={{ marginBottom: 16 }}>
          <Descriptions size="small" column={1}>
            {bills.map((bill) => (
              <Descriptions.Item
                key={bill.id}
                label={`${bill.name} · ${bill.ref}`}
              >
                <Flex gap={8} align="center">
                  <span>{formatAmount(bill.totalAmount)} 元</span>
                  <span>
                    抵扣 {formatAmount(bill.settlementOffsetAmount)} 元
                  </span>
                  {bill.status === 'UNPAID' && bill.totalAmount < 0 ? (
                    <StatusTag tone="amber">待退付</StatusTag>
                  ) : (
                    <EnumStatusTag map={BILL_STATUS} value={bill.status} />
                  )}
                </Flex>
              </Descriptions.Item>
            ))}
          </Descriptions>
        </Card>
      )}

      {unpaidAmount > 0 && (
        <Alert
          type="info"
          showIcon
          title={`周期账单未收 ${formatAmount(unpaidAmount)} 元`}
          description="原周期账单保持不变，请到账单列表按原额继续收取。"
        />
      )}
    </>
  );
}
