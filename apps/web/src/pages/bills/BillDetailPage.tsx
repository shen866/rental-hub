import { Tag } from 'antd-mobile';
import {
  billTitle,
  useBillsControllerGetById,
  useBillsControllerHistory,
} from '@rental-hub/api-client';
import { useNavigate, useParams } from 'react-router-dom';
import { useState } from 'react';
import { mobileStatusColor } from '../../lib/status-color';
import DetailPageLayout from '../../components/DetailPageLayout';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import { billStatusLabels } from '../../lib/labels';
import { formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import BillRelatedBills from './BillRelatedBills';
import { billDetailFields } from './bill-detail-fields';
import BillActions from './BillActions';
import BillDetailRecords from './BillDetailRecords';
import statusStyles from '../../styles/status-tag.module.css';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import styles from './BillDetailPage.module.css';

/** 展示指定账单的明细、收款记录及当前可办理的操作。 */
export default function BillDetailPage() {
  const { billId = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const canVoid = hasPermission(user, 'bill:void');
  const canWriteOff = hasPermission(user, 'bill:write_off');
  const [action, setAction] = useState<'meter' | 'payment' | 'refund' | null>(
    null,
  );
  const detail = useBillsControllerGetById(billId, {
    query: { enabled: canView && Boolean(billId) },
  });
  const history = useBillsControllerHistory(billId, {
    query: { enabled: canView && Boolean(billId) },
  });
  const bill = detail.data?.data as
    import('@rental-hub/api-client').BillDetailResponseDto | undefined;
  return (
    <DetailPageLayout title={bill ? billTitle(bill) : '账单详情'} back="/bills">
      {canView ? (
        <>
          <AsyncContent
            loading={detail.isLoading}
            error={detail.error}
            empty={!bill}
            onRetry={() => void detail.refetch()}
          >
            {bill && (
              <>
                <div className={styles.billSummary}>
                  <div
                    className={`${layoutStyles.inlineActions} ${styles.billAmountRow}`}
                  >
                    <strong
                      className={`${metricStyles.metricValue} ${styles.large}`}
                    >
                      {bill.totalAmount === null
                        ? '待确认'
                        : formatMoney(bill.totalAmount)}
                    </strong>
                    <Tag
                      className={statusStyles.statusTag}
                      color={mobileStatusColor(bill.status)}
                      fill="outline"
                    >
                      {billStatusLabels[bill.status] ?? bill.status}
                    </Tag>
                  </div>
                  <DescriptionList items={billDetailFields(bill)} />
                </div>
                <BillRelatedBills
                  bill={bill}
                  onSelect={(id) => {
                    setAction(null);
                    void navigate(`/bills/${id}`);
                  }}
                />
                <BillDetailRecords
                  bill={bill}
                  history={{
                    data: history.data?.data,
                    isLoading: history.isLoading,
                    error: history.error,
                    refetch: () => void history.refetch(),
                  }}
                />
              </>
            )}
          </AsyncContent>
          {bill && (
            <div className={styles.billActions}>
              <BillActions
                key={bill.id}
                bill={bill}
                canManage={canManage}
                canAdjust={hasPermission(user, 'bill:adjust')}
                canCollect={hasPermission(user, 'payment:collect')}
                canMeter={hasPermission(user, 'meter:record')}
                canRefund={hasPermission(user, 'payment:refund')}
                canVoid={canVoid}
                canWriteOff={canWriteOff}
                action={action}
                onAction={setAction}
              />
            </div>
          )}
        </>
      ) : (
        <p>当前账号没有查看账单的权限。</p>
      )}
    </DetailPageLayout>
  );
}
