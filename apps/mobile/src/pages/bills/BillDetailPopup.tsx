import BillRelatedBills from './BillRelatedBills';
import { isBillAmountLocked } from '@rental-hub/api-client';
import {
  billTitle,
  billSourceLabels,
  billBillingPeriodName,
  billBillingMonth,
} from '@rental-hub/api-client';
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
import { formatDate, formatMoney } from '../../lib/format';
import BillActions from './BillActions';
import BillDetailRecords from './BillDetailRecords';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import layoutStyles from '../../styles/layout.module.css';
import metricStyles from '../../styles/metric.module.css';
import popupStyles from '../../styles/popup.module.css';
import styles from './bill-detail.module.css';

/** 账单详情弹层，包含明细、变更历史与核销记录。 */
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
      bodyClassName={`${popupStyles.bottomSheetBody} ${popupStyles.bottomSheetBodyDetail}`}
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
                      {formatMoney(bill.totalAmount)}
                    </strong>
                    <StatusTag
                      status={bill.status}
                      label={billStatusLabels[bill.status]}
                    />
                  </div>
                  <DescriptionList
                    items={[
                      { label: '账单编号', value: bill.ref },
                      {
                        label: '金额锁定',
                        value: isBillAmountLocked(bill)
                          ? '已锁定，通过关联差额单调整'
                          : '未锁定',
                      },
                      { label: '调整原因 / 备注', value: bill.note ?? '—' },
                      { label: '账期', value: billBillingPeriodName(bill) },
                      {
                        label: '账期年份',
                        value: `${billBillingMonth(bill).slice(0, 4)}年`,
                      },
                      {
                        label: '计费区间',
                        value: `${formatDate(bill.periodStart)} ~ ${formatDate(bill.periodEnd)}`,
                      },
                      {
                        label: '金额确认',
                        value:
                          bill.confirmation === 'CONFIRMED'
                            ? '已确认'
                            : (bill.confirmationReason ?? '待抄表'),
                      },
                      {
                        label: '账单抵扣',
                        value: formatMoney(bill.settlementOffsetAmount),
                      },
                      {
                        label: '账单来源',
                        value: bill.adjustmentType
                          ? '差额调整单'
                          : billSourceLabels[bill.source],
                      },
                      {
                        label: '出账日期',
                        value: formatDate(bill.billingDate),
                      },
                      { label: '应收截止', value: formatDate(bill.dueDate) },
                      {
                        label: '已结金额',
                        value: formatMoney(bill.paidAmount),
                      },
                      {
                        label: '可收金额',
                        value: formatMoney(bill.collectibleAmount),
                      },
                    ]}
                  />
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
              canVoid={canVoid}
              canWriteOff={canWriteOff}
              action={action}
              onAction={setAction}
              onChanged={() => {
                void detail.refetch();
                void history.refetch();
              }}
            />
          </div>
        )}
      </div>
    </Popup>
  );
}
