import { Card, List, NavBar, Tag } from 'antd-mobile';
import { useParams, useSearchParams } from 'react-router-dom';
import { useBillsControllerStatement } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import usePageBack from '../../../hooks/usePageBack';
import { formatDate, formatDateTime, formatMoney } from '../../../lib/format';
import StatementFees from './StatementFees';
import StatementCollectButton from '../StatementCollectButton';
import ShareBillButton from '../ShareBillButton';
import BillFeeDetails from './BillFeeDetails';
import { statementStatus, statementStatusColor } from '../statement-status';
import styles from '../StatementView.module.css';
import layout from '../../../styles/layout.module.css';
import header from '../../../styles/page-header.module.css';

/** 整单详情显示固定票面及实时余额，费用操作只加载当前账单的明细。 */
export default function BillDetailPage() {
  const { statementId = '' } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const back = usePageBack();
  const canView = hasPermission(user, 'bill:view');
  const collect = hasPermission(user, 'payment:collect');
  const query = useBillsControllerStatement(statementId, {
    query: { enabled: canView && !!statementId },
  });
  const bill = query.data?.data;
  const fee = bill?.fees.find((f) => f.id === params.get('fee'));
  const lease = bill?.fees[0]?.lease;
  const tenant = lease?.tenant?.name || '租客';
  const status = bill && statementStatus(bill);
  return (
    <div className={layout.page}>
      <header className={`${header.pageHeader} ${styles.nav}`}>
        <NavBar className={header.pageHeaderNav} onBack={() => back('/bills')}>
          <h1>账单详情</h1>
        </NavBar>
      </header>
      {canView ? (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!bill}
          onRetry={() => void query.refetch()}
        >
          {bill && (
            <div className={styles.detail}>
              <section className={styles.hero}>
                {status && (
                  <Tag color={statementStatusColor(status)}>{status}</Tag>
                )}
                <p>{bill.refundAmount > 0 ? '待退金额' : '当前待收金额'}</p>
                <strong>
                  {formatMoney(bill.refundAmount || bill.collectibleAmount)}
                </strong>
                <small>应收截止日 {formatDate(bill.dueDate)}</small>
              </section>
              <Card>
                <div className={styles.person}>
                  <span className={styles.avatar}>{tenant.slice(0, 1)}</span>
                  <div>
                    <strong>{tenant}</strong>
                    <small>
                      {[lease?.room?.apartment?.name, lease?.room?.roomNo]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                </div>
                <List className={layout.rowList}>
                  {[
                    ['账单号', bill.ref],
                    ['出账时间', formatDateTime(bill.issuedAt)],
                    ['票面合计', formatMoney(bill.totalAmount)],
                    ['已收金额', formatMoney(bill.paidAmount)],
                    ...(bill.offsetAmount
                      ? [['减免 / 抵扣', formatMoney(bill.offsetAmount)]]
                      : []),
                    ...(bill.refundAmount && bill.collectibleAmount
                      ? [['当前待收', formatMoney(bill.collectibleAmount)]]
                      : []),
                  ].map(([label, value]) => (
                    <List.Item key={label} extra={value}>
                      {label}
                    </List.Item>
                  ))}
                </List>
              </Card>
              <StatementFees statement={bill} />
              {fee && <BillFeeDetails key={fee.id} billId={fee.id} />}
              {collect && (
                <footer className={styles.footerButtons}>
                  <ShareBillButton statement={bill} label="分享账单" block />
                  {bill.collectibleAmount > 0 && (
                    <StatementCollectButton statement={bill} block />
                  )}
                </footer>
              )}
            </div>
          )}
        </AsyncContent>
      ) : (
        <p>当前账号没有查看账单的权限。</p>
      )}
    </div>
  );
}
