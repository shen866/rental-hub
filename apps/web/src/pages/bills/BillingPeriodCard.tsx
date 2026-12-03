import { Button, Card } from 'antd-mobile';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { billName, type BillingPeriodDto } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { formatMoney } from '../../lib/format';
import { billStatusLabels } from '../../lib/labels';
import ShareBillButton from './ShareBillButton';
import ResponsivePopup from '../../components/ResponsivePopup';
import popupStyles from '../../styles/popup.module.css';
import styles from './BillGroups.module.css';
import feeStyles from './BillingPeriodCard.module.css';
import { mobileStatusColor } from '../../lib/status-color';

/** 展示整期金额和逐项明细，收款时带上本期仍可核销的费用。 */
export default function BillingPeriodCard({
  period,
}: {
  period: BillingPeriodDto;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const canCollect = hasPermission(user, 'payment:collect');
  const lease = period.bills[0]?.lease;
  const title = [
    lease?.room?.apartment?.name,
    lease?.room?.roomNo,
    `${period.billingMonth.slice(0, 4)}年${Number(period.billingMonth.slice(5))}月`,
  ]
    .filter(Boolean)
    .join(' · ');
  /** 收款页按本期可收费用预填并校验金额。 */
  function collect() {
    const params = new URLSearchParams();
    for (const bill of period.bills) {
      if (
        ['UNPAID', 'PARTIAL', 'PENDING', 'WRITTEN_OFF'].includes(bill.status) &&
        (bill.confirmedAmount ?? 0) > bill.paidAmount
      )
        params.append('billId', bill.id);
    }
    void navigate(`/leases/${period.leaseId}/collect?${params}`);
  }
  return (
    <Card className={feeStyles.summaryCard}>
      <header className={styles.heading}>
        <div>
          <h3>{title}</h3>
          {lease?.tenant?.name && <p>租客 · {lease.tenant.name}</p>}
        </div>
      </header>
      <dl className={styles.metrics}>
        <div>
          <dt>{period.pendingCount ? '已确认应收' : '应收合计'}</dt>
          <dd>{formatMoney(period.totalAmount)}</dd>
        </div>
        <div>
          <dt>已收</dt>
          <dd>{formatMoney(period.paidAmount)}</dd>
        </div>
        <div>
          <dt>可收</dt>
          <dd>{formatMoney(period.collectibleAmount)}</dd>
        </div>
      </dl>
      <div className={styles.actions}>
        <Button
          size="small"
          fill="outline"
          aria-haspopup="dialog"
          onClick={() => setDetailsOpen(true)}
        >
          查看明细
        </Button>
        {canCollect && <ShareBillButton statement={period} />}
        {canCollect && period.collectibleAmount > 0 && (
          <Button size="small" color="primary" onClick={collect}>
            本期收款
          </Button>
        )}
      </div>
      {detailsOpen && (
        <ResponsivePopup
          label="账期费用明细"
          onClose={() => setDetailsOpen(false)}
        >
          <div className={popupStyles.formPopup}>
            <h2 className={popupStyles.popupTitle}>{title}</h2>
            <div className={feeStyles.fees}>
              {period.bills.map((bill) => (
                <Link
                  className={feeStyles.fee}
                  key={bill.id}
                  to={`/bills/${bill.id}`}
                >
                  <span className={feeStyles.name}>{billName(bill)}</span>
                  <span
                    className={feeStyles.status}
                    style={{ color: mobileStatusColor(bill.status) }}
                  >
                    {billStatusLabels[bill.status]}
                  </span>
                  <strong className={feeStyles.amount}>
                    {bill.totalAmount == null
                      ? '待确认'
                      : formatMoney(bill.totalAmount)}
                  </strong>
                </Link>
              ))}
            </div>
          </div>
        </ResponsivePopup>
      )}
    </Card>
  );
}
