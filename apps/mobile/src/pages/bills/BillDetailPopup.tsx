import {
  receivableClassification,
  receivableName,
  receivableSourceLabels,
} from '@rental-hub/api-client';
import { Popup } from 'antd-mobile';
import { Tabs } from '../../components/FieldControls';
import { useRef, useState } from 'react';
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
import BillDetailRecords, { billDetailTabs } from './BillDetailRecords';
import { useScrolledPastHeader } from '../../hooks/useScrolledPastHeader';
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
  const detail = useBillsControllerGetById(billId ?? '', {
    query: { enabled: canView && Boolean(billId) },
  });
  const history = useBillsControllerHistory(billId ?? '', {
    query: { enabled: canView && Boolean(billId) },
  });
  const bill = detail.data?.data as
    import('@rental-hub/api-client').BillDetailResponseDto | undefined;
  const [activeTab, setActiveTab] = useState(billDetailTabs[0].key);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const showTabs =
    Boolean(billId && bill) && !detail.isLoading && !detail.isError;
  const tabsAboveHeader = useScrolledPastHeader(
    headerRef,
    tabsRef,
    showTabs,
    scrollRef,
  );
  const currentTab = billDetailTabs.find((tab) => tab.key === activeTab)?.title;
  const close = () => {
    setAction(null);
    setActiveTab(billDetailTabs[0].key);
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
      <div
        ref={scrollRef}
        className={`${popupStyles.formPopup} ${popupStyles.detailLists} ${styles.billDetail}`}
      >
        <header ref={headerRef} className={styles.billHeader}>
          <h2>{bill ? receivableName(bill) : '账单详情'}</h2>
          {tabsAboveHeader && (
            <span className={layoutStyles.currentDetailTab}>{currentTab}</span>
          )}
        </header>
        {showTabs && (
          <div ref={tabsRef} className={styles.billTabs}>
            <Tabs
              stretch
              autoScroll={false}
              activeKey={activeTab}
              onChange={setActiveTab}
            >
              {billDetailTabs.map(({ key, title }) => (
                <Tabs.Tab key={key} title={title} />
              ))}
            </Tabs>
          </div>
        )}
        <AsyncContent
          loading={detail.isLoading}
          error={detail.error}
          empty={!bill}
          onRetry={() => void detail.refetch()}
        >
          {bill && (
            <>
              <div className={styles.billSummary}>
                <div className={layoutStyles.filterRow}>
                  <StatusTag
                    status={bill.status}
                    label={billStatusLabels[bill.status]}
                  />
                  <strong
                    className={`${metricStyles.metricValue} ${metricStyles.large}`}
                  >
                    {formatMoney(bill.totalAmount)}
                  </strong>
                </div>
                <DescriptionList
                  items={[
                    { label: '账单编号', value: bill.ref },
                    {
                      label: '费用分类',
                      value: receivableClassification(bill),
                    },
                    {
                      label: '账单来源',
                      value: receivableSourceLabels[bill.source],
                    },
                    { label: '费用账期', value: formatDate(bill.periodStart) },
                    { label: '出账日期', value: formatDate(bill.billingDate) },
                    { label: '应收截止', value: formatDate(bill.dueDate) },
                    { label: '已收金额', value: formatMoney(bill.paidAmount) },
                    {
                      label: '可收金额',
                      value: formatMoney(bill.collectibleAmount),
                    },
                  ]}
                />
                <BillActions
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
              <BillDetailRecords
                bill={bill}
                activeTab={activeTab}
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
    </Popup>
  );
}
