import { Alert, Button, Flex, Typography } from 'antd';
import type { Settlement } from '@rental-hub/api-client';
import RefundButton from '../../../components/RefundButton';
import StatusTag from '../../../components/StatusTag';
import {
  settlementProgress,
  type SettlementBillView,
} from '../../../lib/checkout';
import { formatAmount, formatDateTime } from '../../../lib/format';

interface SettlementOverviewCardProps {
  checkoutStatus: string;
  settlement: Settlement | null;
  /** 结算账单（无账单为 undefined） */
  bill: SettlementBillView | undefined;
  isVoided: boolean;
  voidReason?: string | null;
  voidedAt?: string | null;
  /** 租客侧退租才需要收款/退付动作（房东侧无结算账单） */
  isTenantSide: boolean;
  onCollect: () => void;
  onRefunded: () => void;
}

/**
 * 结算概览：净额大数字 + 收付进度 + 主操作（去收款 / 登记退付）+ 作废提示。
 * 页面第一屏回答三件事：轧差多少、收付到哪步、下一步做什么。
 */
export default function SettlementOverviewCard({
  checkoutStatus,
  settlement,
  bill,
  isVoided,
  voidReason,
  voidedAt,
  isTenantSide,
  onCollect,
  onRefunded,
}: SettlementOverviewCardProps) {
  const net = settlement?.settlementNetAmount ?? null;
  const progress = settlementProgress(checkoutStatus, bill);
  const pendingBill =
    checkoutStatus === 'SETTLED' && bill && bill.status !== 'PAID';

  return (
    <div>
      {isVoided && (
        <Alert
          type="warning"
          showIcon
          title="该结算单已作废"
          description={
            <div>
              <div style={{ marginTop: 4, fontSize: 13 }}>
                作废原因：{voidReason ?? '-'}
              </div>
              <div style={{ marginTop: 2, fontSize: 13 }}>
                作废时间：{formatDateTime(voidedAt)}
              </div>
              <div
                style={{ marginTop: 4, fontSize: 12.5, color: 'var(--text-2)' }}
              >
                租约/合同已回退至结算前状态，可重新发起退租/退房生成新的结算单。已发生的收款与押金清算流水保留留痕。
              </div>
            </div>
          }
          style={{ marginBottom: 14 }}
        />
      )}

      <Flex justify="space-between" align="center" gap={16} wrap>
        <div>
          <Typography.Text type="secondary">结算净额</Typography.Text>
          <div
            className="num"
            style={{
              fontSize: 32,
              fontWeight: 800,
              lineHeight: 1.25,
              color:
                net !== null && net !== undefined
                  ? net > 0
                    ? 'var(--danger)'
                    : net < 0
                      ? 'var(--success)'
                      : 'var(--text-1)'
                  : 'var(--text-1)',
            }}
          >
            {net !== null && net !== undefined ? (
              <>
                {net > 0 ? '+' : net < 0 ? '−' : ''}
                {formatAmount(Math.abs(net))}
                <span style={{ fontSize: 13, fontWeight: 400, marginLeft: 8 }}>
                  元（
                  {net > 0 ? '租客补收' : net < 0 ? '退付租客' : '两清'}）
                </span>
              </>
            ) : (
              '—'
            )}
          </div>
          <Flex align="center" gap={8} style={{ marginTop: 6 }}>
            <StatusTag tone={progress.tone}>{progress.label}</StatusTag>
            {settlement && (
              <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                结算时间：{formatDateTime(settlement.createdAt)}
              </Typography.Text>
            )}
          </Flex>
        </div>

        {isTenantSide && pendingBill && bill && (
          <div>
            {bill.totalAmount > 0 ? (
              <Button type="primary" onClick={onCollect}>
                去收款
              </Button>
            ) : bill.totalAmount < 0 ? (
              <RefundButton billId={bill.id} onSuccess={onRefunded} />
            ) : null}
          </div>
        )}
      </Flex>
    </div>
  );
}
