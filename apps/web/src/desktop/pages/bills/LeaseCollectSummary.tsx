import { Card, Flex, List, Typography } from 'antd';
import { BillStatus } from '@rental-hub/api-client';
import type { LeaseBillGroupDto } from '@rental-hub/api-client';
import { billName, billRemaining, renderBillContent } from './bill';
import { formatAmount } from '../../lib/format';
import StatusTag from '../../components/StatusTag';

const { Text } = Typography;

/** 「一次收齐」收款弹窗的租约级摘要卡片：未结账单明细 + 合计待收（待抄表账单按已确认金额计） */
export default function LeaseCollectSummary({
  group,
}: {
  group: LeaseBillGroupDto;
}) {
  return (
    <Card size="small" style={{ marginBottom: 16 }}>
      {/* 头部：房间 · 租客 + 逾期标记 */}
      <Flex justify="space-between" align="center" gap={8}>
        <div>
          <b>
            {group.roomNo} · {group.tenantName}
          </b>
          <div className="ux-note" style={{ marginTop: 2 }}>
            {group.apartmentName} · {group.unsettled.length} 笔未结账单
            {group.pendingCount > 0 &&
              `（含 ${group.pendingCount} 笔待抄表，先收已确认金额）`}
          </div>
        </div>
        {group.hasOverdue && (
          <StatusTag tone="red">逾期 {group.maxOverdueDays} 天</StatusTag>
        )}
      </Flex>

      {/* 未结账单明细：待抄表账单灰显并标注；负额为退付，标红提示 */}
      <List
        size="small"
        style={{ marginTop: 4 }}
        dataSource={group.unsettled}
        renderItem={(bill) => {
          const pending = bill.status === BillStatus.PENDING;
          const remaining = billRemaining(bill);
          return (
            <List.Item style={{ paddingInline: 0 }}>
              <div
                style={{
                  width: '100%',
                  color: pending ? 'var(--text-3)' : 'var(--text-1)',
                }}
              >
                <Flex justify="space-between" align="baseline" gap={8}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {billName(bill)}
                  </span>
                  <span
                    style={{
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 600,
                      color: remaining < 0 ? 'var(--danger)' : 'var(--text-1)',
                    }}
                  >
                    ¥{formatAmount(remaining)}
                  </span>
                </Flex>
                <Flex
                  justify="space-between"
                  align="center"
                  gap={8}
                  style={{ marginTop: 2 }}
                >
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    {renderBillContent(bill)}
                  </Text>
                  {remaining < 0 ? (
                    <StatusTag tone="gray">退付</StatusTag>
                  ) : (
                    pending && (
                      <StatusTag tone="gray">
                        待抄表 · 可先收已确认金额
                      </StatusTag>
                    )
                  )}
                </Flex>
              </div>
            </List.Item>
          );
        }}
      />

      {/* 合计待收 */}
      <Flex
        justify="space-between"
        align="baseline"
        style={{
          marginTop: 4,
          paddingTop: 10,
          borderTop: '1px dashed var(--border)',
        }}
      >
        <Text type="secondary">合计待收</Text>
        <span
          style={{
            fontSize: 24,
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            color: group.hasOverdue ? 'var(--danger)' : 'var(--text-1)',
          }}
        >
          ¥{formatAmount(group.totalRemaining)}
        </span>
      </Flex>
    </Card>
  );
}
