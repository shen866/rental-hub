import dayjs from 'dayjs';
import { BillSource, BillStatus } from '@rental-hub/api-client';
import type { LeaseBillGroupDto } from '@rental-hub/api-client';
import { BILL_SOURCE, enumLabel } from '../constants/enums';
import { billRemaining, depositBillName, renderBillContent } from '../lib/bill';
import { formatAmount } from '../lib/format';
import StatusTag from './StatusTag';

/** 「一次收齐」收款弹窗的租约级摘要卡片：未结账单明细 + 本次可收合计（待抄表不参与） */
export default function LeaseCollectSummary({
  group,
}: {
  group: LeaseBillGroupDto;
}) {
  return (
    <div
      style={{
        border: '1px solid var(--border)',
        borderRadius: 8,
        background: '#fafafa',
        padding: '14px 16px',
        marginBottom: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <b>
            {group.apartmentName} {group.roomNo} · {group.tenantName}
          </b>
          <div className="ux-note" style={{ marginTop: 2 }}>
            {group.unsettled.length} 笔未结账单
            {group.pendingCount > 0 &&
              `（含 ${group.pendingCount} 笔待抄表，先收已确认金额）`}
          </div>
        </div>
        {group.hasOverdue && (
          <StatusTag tone="red">逾期 {group.maxOverdueDays} 天</StatusTag>
        )}
      </div>
      {/* 未结账单明细：待抄表账单灰显并标注不参与本次收款 */}
      <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
        {group.unsettled.map((b) => {
          const pending = b.status === BillStatus.PENDING;
          return (
            <div
              key={b.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 8,
                fontSize: 13,
                color: pending ? 'var(--text-3)' : 'var(--text-1)',
              }}
            >
              <span>
                {b.source === BillSource.DEPOSIT
                  ? (depositBillName(b) ?? enumLabel(BILL_SOURCE, b.source))
                  : `${dayjs(b.billingDate).format('YYYY-MM')} 账期`}{' '}
                · {renderBillContent(b)}
                {pending && (
                  <StatusTag tone="gray">待抄表 · 可先收已确认金额</StatusTag>
                )}
              </span>
              <span
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                }}
              >
                {formatAmount(billRemaining(b))}
              </span>
            </div>
          );
        })}
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginTop: 12,
          paddingTop: 10,
          borderTop: '1px dashed var(--border)',
        }}
      >
        <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
          本次可收（待抄表不计入）
        </span>
        <span
          style={{
            fontSize: 26,
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            color: group.hasOverdue ? 'var(--danger)' : 'var(--text-1)',
          }}
        >
          {formatAmount(group.collectibleRemaining)}
        </span>
      </div>
    </div>
  );
}
