import BillRelatedBills from './BillRelatedBills';
import { billTitle } from '@rental-hub/api-client';
import { billDetailFields } from './bill-detail-fields';
import { Popup } from 'antd-mobile';
import { useState } from 'react';
import {
  useBillsControllerGetById,
  useBillsControllerHistory,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import StatusTag from '../../components/StatusTag';
import { billStatusLabels } from '../../lib/labels';
import { formatMoney } from '../../lib/format';
import BillActions from './BillActions';
import BillDetailRecords from './BillDetailRecords';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import popupStyles from '../../styles/popup.module.css';
import styles from './bill-detail.module.css';

/** 账单详情弹层，包含明细、收款记录与折叠的变更历史。 */
export default function BillDetailPopup({
  billId,
  onClose,
}: {
  billId: string | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const canView = hasPermission(user, 'bill:view');
  const canManage = hasPermission(user, 'bill:manage');
  const canVoid = hasPermission(user, 'bill:void');
  const canWriteOff = hasPermission(user, 'bill:write_off');
  const [action, setAction] = useState<'meter' | 'payment' | 'refund' | null>(
    null,
  );
  const [relatedSelection, setRelatedSelection] = useState<{
    parentId: string;
    id: string;
  } | null>(null);
  const activeBillId =
    relatedSelection?.parentId === billId ? relatedSelection.id : billId;
  const detail = useBillsControllerGetById(activeBillId ?? '', {
    query: { enabled: canView && Boolean(billId) },
  });
  const history = useBillsControllerHistory(activeBillId ?? '', {
    query: { enabled: canView && Boolean(billId) },
  });
  const bill = detail.data?.data as
    import('@rental-hub/api-client').BillDetailResponseDto | undefined;
  const close = () => {
    setAction(null);
    setRelatedSelection(null);
    onClose();
  };

  return (
    <Popup
      visible={Boolean(billId)}
      onMaskClick={close}
      onClose={close}
      bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyList}`}
      data-mobile-popup="bill-detail"
      showCloseButton
      destroyOnClose
    >
      <div className={styles.billDetailLayout}>
        <div
          className={`${popupStyles.formPopup} ${popupStyles.detailLists} ${styles.billDetail} ${styles.billDetailContent}`}
        >
          <header className={styles.billHeader}>
            <h2>{bill ? billTitle(bill) : '账单详情'}</h2>
          </header>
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
                      className={`${metricStyles.metricValue} ${metricStyles.large}`}
                    >
                      {bill.totalAmount === null
                        ? '待确认'
                        : formatMoney(bill.totalAmount)}
                    </strong>
                    <StatusTag
                      status={bill.status}
                      label={billStatusLabels[bill.status]}
                    />
                  </div>
                  <DescriptionList items={billDetailFields(bill)} />
                </div>
                <BillRelatedBills
                  bill={bill}
                  onSelect={(id) => {
                    setAction(null);
                    if (billId) setRelatedSelection({ parentId: billId, id });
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
        </div>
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
      </div>
    </Popup>
  );
}
